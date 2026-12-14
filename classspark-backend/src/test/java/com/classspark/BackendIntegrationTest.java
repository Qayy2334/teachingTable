package com.classspark;

import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import tools.jackson.databind.node.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.io.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.zip.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT,properties={"classspark.allow-registration=true","classspark.secure-cookie=false"})
@Import(BackendIntegrationTest.TimeConfig.class)
class BackendIntegrationTest {
    static final EmbeddedPostgres POSTGRES=startPostgres();
    static EmbeddedPostgres startPostgres(){try{return EmbeddedPostgres.builder().start();}catch(Exception e){throw new ExceptionInInitializerError(e);}}
    @DynamicPropertySource static void properties(DynamicPropertyRegistry properties){properties.add("spring.datasource.url",()->POSTGRES.getJdbcUrl("postgres","postgres"));properties.add("spring.datasource.username",()->"postgres");properties.add("spring.datasource.password",()->"");properties.add("classspark.storage-root",()->System.getProperty("java.io.tmpdir")+"/classspark-test-"+UUID.randomUUID());}
    @Value("${local.server.port}") int port;
    @Autowired TestClock clock;
    @Autowired WorkspaceService workspaceService;
    @AfterAll static void close()throws Exception{POSTGRES.close();}
    @BeforeEach void time(){clock.now=Instant.parse("2026-12-07T00:00:00Z").toEpochMilli();}
    static class TestClock extends Clock {volatile long now;public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId zone){return this;}public Instant instant(){return Instant.ofEpochMilli(now);}public long millis(){return now;}}
    @TestConfiguration static class TimeConfig {@Bean @Primary TestClock testClock(){return new TestClock();}}
    class Client {
        final HttpClient http=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).connectTimeout(Duration.ofSeconds(5)).build();String csrf;
        HttpResponse<byte[]> call(String method,String path,String json,int expected)throws Exception{
            if(!method.equals("GET")&&csrf==null){var token=call("GET","/auth/csrf",null,200);csrf=Json.parse(new String(token.body(),StandardCharsets.UTF_8)).path("token").asText();}
            var builder=HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api"+path)).timeout(Duration.ofSeconds(15));if(csrf!=null)builder.header("X-XSRF-TOKEN",csrf);if(json!=null)builder.header("Content-Type","application/json");
            var result=http.send(builder.method(method,json==null?HttpRequest.BodyPublishers.noBody():HttpRequest.BodyPublishers.ofString(json)).build(),HttpResponse.BodyHandlers.ofByteArray());if(result.statusCode()==403&&expected!=403){var jar=((CookieManager)http.cookieHandler().orElseThrow()).getCookieStore();System.out.println("CSRF diagnostic "+method+" "+path+" cookieMatch="+jar.getCookies().stream().filter(c->c.getName().equals("XSRF-TOKEN")).map(c->c.getValue().equals(csrf)+":"+c.getPath()+":"+c.getSecure()).toList());}assertEquals(expected,result.statusCode(),new String(result.body(),StandardCharsets.UTF_8));return result;
        }
        ObjectNode json(String method,String path,ObjectNode body,int status)throws Exception{return Json.parse(new String(call(method,path,body==null?null:Json.write(body),status).body(),StandardCharsets.UTF_8));}
        Client account()throws Exception{json("POST","/auth/register",Json.object().put("email",UUID.randomUUID()+"@example.com").put("password","test-password-123").put("name","测试老师"),200);csrf=null;return this;}
        ObjectNode get()throws Exception{return json("GET","/workspace",null,200);}
        ObjectNode seed()throws Exception{var previous=get();return json("PUT","/workspace",Json.object().put("revision",previous.path("revision").asLong()).set("workspace",Fixtures.workspace()),200);}
        ObjectNode start(ObjectNode envelope,int count)throws Exception{var body=Fixtures.start();body.put("requestId",Json.uuid()).put("count",count).put("revision",envelope.path("revision").asLong());return json("POST","/matches",body,200);}
        ObjectNode upload(String id,ObjectNode doc,String filename,byte[] file,int expected)throws Exception{
            if(csrf==null)csrf=json("GET","/auth/csrf",null,200).path("token").asText();String boundary="classspark-"+UUID.randomUUID();ByteArrayOutputStream bytes=new ByteArrayOutputStream();bytes.write(("--"+boundary+"\r\nContent-Disposition: form-data; name=\"document\"\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n"+Json.write(doc)+"\r\n").getBytes(StandardCharsets.UTF_8));if(file!=null){bytes.write(("--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\""+filename+"\"\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes(StandardCharsets.UTF_8));bytes.write(file);bytes.write("\r\n".getBytes(StandardCharsets.UTF_8));}bytes.write(("--"+boundary+"--\r\n").getBytes(StandardCharsets.UTF_8));var result=http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/courseware/"+id)).header("X-XSRF-TOKEN",csrf).header("Content-Type","multipart/form-data; boundary="+boundary).PUT(HttpRequest.BodyPublishers.ofByteArray(bytes.toByteArray())).build(),HttpResponse.BodyHandlers.ofString());assertEquals(expected,result.statusCode(),result.body());return Json.parse(result.body());
        }
    }
    @Test void mixedOptionCountsPersistAndWorkThroughHttpMatches()throws Exception{
        Client teacher=new Client().account();var initial=teacher.get();var data=Fixtures.workspace();var questions=(ArrayNode)data.path("banks").get(0).path("questions");
        ((ObjectNode)questions.get(0)).set("options",Json.array().add("正确").add("错误"));
        ((ObjectNode)questions.get(1)).set("options",Json.array().add("错误一").add("错误二").add("错误三").add("错误四").add("错误五").add("正确"));
        ((ObjectNode)questions.get(1)).put("answer",5);
        var saved=teacher.json("PUT","/workspace",Json.object().put("revision",initial.path("revision").asLong()).set("workspace",data),200);
        assertEquals(2,saved.path("workspace").path("banks").get(0).path("questions").get(0).path("options").size());
        assertEquals(6,teacher.get().path("workspace").path("banks").get(0).path("questions").get(1).path("options").size());
        var opened=teacher.start(saved,2);var active=opened.path("workspace").path("activeMatch");String id=Json.text(active,"id");
        for(int side=0;side<2;side++)for(var q:active.path("players").get(side).path("questions")){
            assertEquals("正确",q.path("options").get(q.path("answer").asInt()).asText());
            teacher.json("POST","/matches/"+id+"/answers",Json.object().put("side",side).put("questionId",Json.text(q,"id")).put("choice",q.path("options").size()),400);
            teacher.json("POST","/matches/"+id+"/answers",Json.object().put("side",side).put("questionId",Json.text(q,"id")).put("choice",q.path("answer").asInt()),200);
        }
        var result=teacher.get().path("workspace").path("matches").get(0);
        assertEquals(20,result.path("players").get(0).path("score").asInt());assertEquals(20,result.path("players").get(1).path("score").asInt());
    }
    @Test void loginLogoutAndPersistentWorkspace()throws Exception{
        Client teacher=new Client();String email=UUID.randomUUID()+"@example.com";
        teacher.json("POST","/auth/register",Json.object().put("email",email).put("password","test-password-123").put("name","Login Test"),200);teacher.csrf=null;
        teacher.seed();teacher.call("POST","/auth/logout","{}",200);teacher.csrf=null;
        teacher.call("GET","/workspace",null,401);
        teacher.call("POST","/auth/login",Json.write(Json.object().put("email",email).put("password","incorrect-password")),401);
        teacher.json("POST","/auth/login",Json.object().put("email",email).put("password","test-password-123"),200);teacher.csrf=null;
        assertEquals(2,teacher.get().path("workspace").path("students").size());
        new Client().call("POST","/auth/login",Json.write(Json.object().put("email",UUID.randomUUID()+"@example.com").put("password","incorrect-password")),401);
    }
    @Test void csrfAuthenticationOwnershipAndOptimisticConflict()throws Exception{
        new Client().call("GET","/workspace",null,401);
        var noCsrf=HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/auth/register")).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString("{}")).build(),HttpResponse.BodyHandlers.ofString());assertEquals(403,noCsrf.statusCode());
        Client teacher=new Client().account(),other=new Client().account();var saved=teacher.seed();assertEquals(2,saved.path("workspace").path("students").size());assertEquals(0,other.get().path("workspace").path("students").size());teacher.call("PUT","/workspace",Json.write(Json.object().put("revision",0).set("workspace",Fixtures.workspace())),409);
        var fake=Fixtures.workspace();((ArrayNode)fake.path("matches")).add(Json.object().put("winner",0).put("score",999999));var result=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",fake),200);assertEquals(0,result.path("workspace").path("matches").size());
    }
    @Test void simultaneousAnswersSettleOnceAndRevokeRecalculates()throws Exception{
        Client teacher=new Client().account();var opened=teacher.start(teacher.seed(),1);ObjectNode active=(ObjectNode)opened.path("workspace").path("activeMatch");String id=Json.text(active,"id");
        teacher.call("POST","/matches/"+id+"/finish","{}",409);
        List<CompletableFuture<Void>> calls=new ArrayList<>();for(int side=0;side<2;side++){final int player=side;calls.add(CompletableFuture.runAsync(()->{try{var q=active.path("players").get(player).path("questions").get(0);teacher.json("POST","/matches/"+id+"/answers",Json.object().put("side",player).put("questionId",Json.text(q,"id")).put("choice",player==0?q.path("answer").asInt():(q.path("answer").asInt()+1)%4),200);}catch(Exception e){throw new CompletionException(e);}}));}CompletableFuture.allOf(calls.toArray(CompletableFuture[]::new)).join();
        var finished=teacher.json("POST","/matches/"+id+"/finish",Json.object(),200);assertEquals(1,finished.path("workspace").path("matches").size());assertEquals(0,finished.path("workspace").path("matches").get(0).path("winner").asInt());assertFalse(finished.path("workspace").has("activeMatch"));
        teacher.json("POST","/matches/"+id+"/finish",Json.object(),200);assertEquals(1,teacher.get().path("workspace").path("matches").size());
        var ranked=teacher.call("GET","/leaderboard?classId=c1&subjectId=chinese",null,200);assertTrue(new String(ranked.body(),StandardCharsets.UTF_8).contains("\"points\":10"));
        teacher.json("POST","/matches/"+id+"/revoke",Json.object().put("reason","测试撤销"),200);var board=Json.MAPPER.readTree(teacher.call("GET","/leaderboard?classId=c1&subjectId=chinese",null,200).body());for(var row:board)assertEquals(0,row.path("played").asInt());
    }
    @Test void timeoutQuotaCancellationAndStartIdempotency()throws Exception{
        Client teacher=new Client().account();var saved=teacher.seed();var request=Fixtures.start();request.put("requestId",Json.uuid()).put("count",1).put("revision",saved.path("revision").asLong());((ObjectNode)request.path("quota")).put("mode","matches").put("limit",1);var opened=teacher.json("POST","/matches",request,200);teacher.json("POST","/matches",request,200);clock.now+=10001;var expired=teacher.get();assertEquals(-5,expired.path("workspace").path("matches").get(0).path("players").get(0).path("score").asInt());request.put("requestId",Json.uuid()).put("revision",expired.path("revision").asLong());teacher.call("POST","/matches",Json.write(request),400);
        ((ObjectNode)request.path("quota")).put("mode","unlimited");var second=teacher.json("POST","/matches",request,200);String id=Json.text(second.path("workspace").path("activeMatch"),"id");var cancelled=teacher.json("POST","/matches/"+id+"/cancel",Json.object(),200);assertEquals("cancelled",cancelled.path("workspace").path("matches").get(1).path("status").asText());assertEquals(2,cancelled.path("workspace").path("matches").size());
    }
    @Test void deleteUnusedSubjectCleansQuotasAndChecksRevisionAndOwnership()throws Exception{
        Client teacher=new Client().account(),other=new Client().account();var saved=teacher.seed();
        ObjectNode data=(ObjectNode)saved.path("workspace").deepCopy();
        ((ArrayNode)data.path("subjects")).add(Json.object().put("id","unused").put("name","未使用科目"));
        ((ObjectNode)data.path("quotas")).set("c1:unused",Json.object().put("mode","matches").put("limit",3));
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        long revision=saved.path("revision").asLong();
        other.json("POST","/subjects/unused/delete",Json.object().put("revision",other.get().path("revision").asLong()),404);
        assertEquals(2,teacher.get().path("workspace").path("subjects").size());
        var deleted=teacher.json("POST","/subjects/unused/delete",Json.object().put("revision",revision),200);
        assertEquals(revision+1,deleted.path("revision").asLong());
        assertEquals(1,deleted.path("workspace").path("subjects").size());
        assertFalse(deleted.path("workspace").path("quotas").has("c1:unused"));
        assertEquals(saved.path("workspace").path("banks"),deleted.path("workspace").path("banks"));
        assertEquals(saved.path("workspace").path("students"),deleted.path("workspace").path("students"));
        teacher.json("POST","/subjects/chinese/delete",Json.object().put("revision",revision),409);
        teacher.json("POST","/subjects/chinese/delete",Json.object().put("revision",deleted.path("revision").asLong()),400);
        assertEquals(3,other.get().path("workspace").path("subjects").size());
    }
    @Test void deletingSubjectProtectsBanksActiveMatchesAndHistory()throws Exception{
        Client teacher=new Client().account();var saved=teacher.seed();ObjectNode data=(ObjectNode)saved.path("workspace").deepCopy();
        ((ArrayNode)data.path("subjects")).add(Json.object().put("id","spare").put("name","其他科目"));
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        var bankError=teacher.json("POST","/subjects/chinese/delete",Json.object().put("revision",saved.path("revision").asLong()),400);
        assertTrue(bankError.path("message").asText().contains("题库"));
        var opened=teacher.start(saved,1);
        var activeError=teacher.json("POST","/subjects/chinese/delete",Json.object().put("revision",opened.path("revision").asLong()),400);
        assertTrue(activeError.path("message").asText().contains("正在进行"));
        String id=Json.text(opened.path("workspace").path("activeMatch"),"id");
        saved=teacher.json("POST","/matches/"+id+"/cancel",Json.object(),200);
        data=(ObjectNode)saved.path("workspace").deepCopy();data.set("banks",Json.array());
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        var historyError=teacher.json("POST","/subjects/chinese/delete",Json.object().put("revision",saved.path("revision").asLong()),400);
        assertTrue(historyError.path("message").asText().contains("历史比赛"));
        data=(ObjectNode)saved.path("workspace").deepCopy();data.set("subjects",Json.array().add(Json.object().put("id","spare").put("name","其他科目")));data.set("quotas",Json.object());
        teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),400);
        assertEquals(2,teacher.get().path("workspace").path("subjects").size());
        assertEquals(1,teacher.get().path("workspace").path("matches").size());
    }
    @Test void deletingSubjectProtectsCoursewareIncludingRecycleBin()throws Exception{
        Client teacher=new Client().account();var saved=teacher.get();long revision=saved.path("revision").asLong();
        var doc=Json.object().put("id","lesson").put("revision","v1").put("name","英语课件").put("subjectId","english").put("bankId","");
        var stored=teacher.upload("lesson",doc,"lesson.pptx",pptx(),200);
        var coursewareError=teacher.json("POST","/subjects/english/delete",Json.object().put("revision",revision),400);
        assertTrue(coursewareError.path("message").asText().contains("课件"));
        ObjectNode data=(ObjectNode)saved.path("workspace").deepCopy();ArrayNode subjects=Json.array();for(var subject:data.path("subjects"))if(!"english".equals(Json.text(subject,"id")))subjects.add(subject);data.set("subjects",subjects);
        teacher.json("PUT","/workspace",Json.object().put("revision",revision).set("workspace",data),400);
        teacher.upload("lesson",stored.deepCopy().put("trashedAt",clock.now),null,null,200);
        teacher.json("POST","/subjects/english/delete",Json.object().put("revision",revision),400);
        teacher.call("DELETE","/courseware/lesson",null,204);
        var deleted=teacher.json("POST","/subjects/english/delete",Json.object().put("revision",revision),200);
        assertEquals(2,deleted.path("workspace").path("subjects").size());
    }
    @Test void coursewareFilePersistenceVersionIsolationAndTenantAccess()throws Exception{
        Client teacher=new Client().account(),other=new Client().account();teacher.seed();var doc=Json.object().put("id","lesson1").put("revision","v1").put("name","课件").put("subjectId","chinese").put("bankId","b1").put("description","").put("grade","").put("unit","").put("favorite",false);
        byte[] pptx=pptx();var stored=teacher.upload("lesson1",doc,"lesson.pptx",pptx,200);assertEquals(2,stored.path("pageCount").asInt());assertEquals(pptx.length,stored.path("size").asLong());assertArrayEquals(pptx,teacher.call("GET","/courseware/lesson1/file?revision=v1",null,200).body());other.call("GET","/courseware/lesson1/file?revision=v1",null,404);
        teacher.call("PUT","/courseware/lesson1/progress",Json.write(Json.object().put("revision","v1").put("classId","c1").put("page",1)),204);var progress=teacher.json("GET","/courseware/lesson1/progress?revision=v1&classId=c1",null,200);assertEquals(1,progress.path("page").asInt());assertEquals(0,teacher.call("GET","/courseware/lesson1/progress?revision=v1&classId=c2",null,200).body().length);
        var replaced=stored.deepCopy().put("revision","v2");teacher.upload("lesson1",replaced,"bad.pptx",new byte[]{1,2,3},400);assertEquals("v1",teacher.json("GET","/courseware/lesson1",null,200).path("revision").asText());var newer=teacher.upload("lesson1",replaced,"lesson.pptx",pptx,200);assertEquals(0,teacher.call("GET","/courseware/lesson1/progress?revision=v2&classId=c1",null,200).body().length);
        teacher.upload("lesson1",newer.deepCopy().put("trashedAt",clock.now),null,null,200);teacher.call("DELETE","/courseware/lesson1",null,204);teacher.call("GET","/courseware/lesson1/file?revision=v1",null,404);
    }
    @Test void batchStudentDeletionIsAtomicScopedAndKeepsSnapshots()throws Exception{
        Client teacher=new Client().account(),other=new Client().account();var saved=teacher.seed();var data=(ObjectNode)saved.path("workspace").deepCopy();
        ((ObjectNode)data.path("seats")).set("c1",Json.parse("{\"rows\":2,\"cols\":2,\"aisles\":[],\"blocked\":[],\"locked\":[0],\"assignments\":{\"0\":\"s1\",\"1\":\"s2\"}}"));
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        var request=Json.object().put("revision",saved.path("revision").asLong()).put("classId","c1").set("studentIds",Json.array().add("s1").add("missing"));
        teacher.json("POST","/students/delete",request,400);assertEquals(2,teacher.get().path("workspace").path("students").size());
        request.set("studentIds",Json.array().add("s1").add("s2"));request.put("classId","c2");teacher.json("POST","/students/delete",request,400);request.put("classId","c1");
        request.put("revision",other.get().path("revision").asLong());other.json("POST","/students/delete",request,400);
        request.put("revision",saved.path("revision").asLong()-1);teacher.json("POST","/students/delete",request,409);
        var opened=teacher.start(saved,1);request.put("revision",opened.path("revision").asLong());teacher.json("POST","/students/delete",request,400);
        String matchId=Json.text(opened.path("workspace").path("activeMatch"),"id");teacher.json("POST","/matches/"+matchId+"/cancel",Json.object(),200);
        request.put("revision",teacher.get().path("revision").asLong());var deleted=teacher.json("POST","/students/delete",request,200).path("workspace");
        assertEquals(0,deleted.path("students").size());assertEquals(0,deleted.path("seats").path("c1").path("assignments").size());assertEquals(0,deleted.path("seats").path("c1").path("locked").size());
        assertEquals(1,deleted.path("matches").size());assertEquals("学生甲",deleted.path("matches").get(0).path("players").get(0).path("name").asText());assertEquals(0,teacher.get().path("workspace").path("students").size());
    }
    @Test void classDeletionCleansRosterRulesAndProgressButKeepsFilesAndHistory()throws Exception{
        Client teacher=new Client().account();byte[] original=pptx();var saved=teacher.seed();var data=(ObjectNode)saved.path("workspace").deepCopy();
        ((ObjectNode)data.path("quotas")).set("c1:chinese",Json.object().put("mode","matches").put("limit",5));
        ((ObjectNode)data.path("seats")).set("c1",Json.parse("{\"rows\":2,\"cols\":2,\"aisles\":[],\"blocked\":[],\"locked\":[],\"assignments\":{\"0\":\"s1\"}}"));
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        teacher.upload("lesson",Json.object().put("id","lesson").put("revision","v1").put("name","课件").put("subjectId","chinese").put("bankId","b1"),"lesson.pptx",original,200);
        for(String id:List.of("c1","c2"))teacher.call("PUT","/courseware/lesson/progress",Json.write(Json.object().put("revision","v1").put("classId",id).put("page",1)),204);
        var opened=teacher.start(saved,1);long revision=opened.path("revision").asLong();
        teacher.json("POST","/classes/c1/delete",Json.object().put("revision",revision),400);
        var legacy=(ObjectNode)opened.path("workspace").deepCopy();legacy.set("classes",Json.array().add(legacy.path("classes").get(1)));legacy.set("students",Json.array());legacy.set("seats",Json.object());legacy.set("quotas",Json.object());
        teacher.json("PUT","/workspace",Json.object().put("revision",revision).set("workspace",legacy),400);
        teacher.json("POST","/matches/"+Json.text(opened.path("workspace").path("activeMatch"),"id")+"/cancel",Json.object(),200);
        var deleted=teacher.json("POST","/classes/c1/delete",Json.object().put("revision",teacher.get().path("revision").asLong()),200).path("workspace");
        assertEquals(1,deleted.path("classes").size());assertEquals("c2",deleted.path("classes").get(0).path("id").asText());assertEquals(0,deleted.path("students").size());assertEquals(0,deleted.path("seats").size());assertEquals(0,deleted.path("quotas").size());
        assertEquals("一班",deleted.path("matches").get(0).path("className").asText());assertEquals(0,teacher.call("GET","/courseware/lesson/progress?revision=v1&classId=c1",null,200).body().length);
        assertEquals(1,teacher.json("GET","/courseware/lesson/progress?revision=v1&classId=c2",null,200).path("page").asInt());assertArrayEquals(original,teacher.call("GET","/courseware/lesson/file?revision=v1",null,200).body());
        teacher.json("POST","/classes/c1/delete",Json.object().put("revision",teacher.get().path("revision").asLong()),404);
    }
    @Test void bankDeletionUnlinksCoursewareIncludingTrashAndPreservesOriginalFiles()throws Exception{
        Client teacher=new Client().account(),other=new Client().account();byte[] original=pptx();var saved=teacher.seed();other.seed();
        var doc=Json.object().put("id","lesson").put("revision","v1").put("name","课件").put("subjectId","chinese").put("bankId","b1");
        var stored=teacher.upload("lesson",doc.deepCopy(),"lesson.pptx",original,200);other.upload("lesson",doc.deepCopy(),"lesson.pptx",original,200);
        var trash=teacher.upload("trash",doc.deepCopy().put("id","trash").put("trashedAt",clock.now),"trash.pptx",original,200);
        var opened=teacher.start(saved,1);teacher.json("POST","/banks/b1/delete",Json.object().put("revision",opened.path("revision").asLong()),400);
        teacher.json("POST","/matches/"+Json.text(opened.path("workspace").path("activeMatch"),"id")+"/cancel",Json.object(),200);
        var deleted=teacher.json("POST","/banks/b1/delete",Json.object().put("revision",teacher.get().path("revision").asLong()),200).path("workspace");
        assertEquals(0,deleted.path("banks").size());assertEquals(1,deleted.path("matches").size());assertFalse(deleted.path("matches").get(0).path("players").get(0).path("questions").isEmpty());
        var updated=teacher.json("GET","/courseware/lesson",null,200);assertEquals("",updated.path("bankId").asText());assertEquals(stored.path("serverVersion").asLong()+1,updated.path("serverVersion").asLong());
        assertEquals("",teacher.json("GET","/courseware/trash",null,200).path("bankId").asText());assertTrue(teacher.json("GET","/courseware/trash",null,200).has("trashedAt"));
        assertEquals("b1",other.json("GET","/courseware/lesson",null,200).path("bankId").asText());assertEquals(1,other.get().path("workspace").path("banks").size());
        assertArrayEquals(original,teacher.call("GET","/courseware/lesson/file?revision=v1",null,200).body());
        teacher.upload("lesson",stored.deepCopy().put("bankId",""),null,null,409);
    }
    @Test void batchQuestionDeletionValidatesWholeSelectionAndKeepsActiveQuestionSnapshots()throws Exception{
        Client teacher=new Client().account(),other=new Client().account();var opened=teacher.start(teacher.seed(),2);long revision=opened.path("revision").asLong();
        var body=Json.object().put("revision",revision).set("questionIds",Json.array().add("q1").add("missing"));teacher.json("POST","/banks/b1/questions/delete",body,400);
        assertEquals(2,teacher.get().path("workspace").path("banks").get(0).path("questions").size());
        body.set("questionIds",Json.array());teacher.json("POST","/banks/b1/questions/delete",body,400);
        body.set("questionIds",Json.array().add("q1").add("q2"));body.put("revision",other.get().path("revision").asLong());other.json("POST","/banks/b1/questions/delete",body,404);body.put("revision",revision);
        var deleted=teacher.json("POST","/banks/b1/questions/delete",body,200).path("workspace");assertEquals(0,deleted.path("banks").get(0).path("questions").size());assertEquals(2,deleted.path("activeMatch").path("players").get(0).path("questions").size());
        var active=deleted.path("activeMatch");String matchId=Json.text(active,"id");
        for(int side=0;side<2;side++)for(var q:active.path("players").get(side).path("questions"))teacher.json("POST","/matches/"+matchId+"/answers",Json.object().put("side",side).put("questionId",Json.text(q,"id")).put("choice",q.path("answer").asInt()),200);
        assertEquals(2,teacher.get().path("workspace").path("matches").get(0).path("players").get(0).path("correct").asInt());
    }
    @Test void subjectOrderPersistsAcrossSavesAppendDeletionAndLegacyData()throws Exception{
        Client teacher=new Client().account(),other=new Client().account();var saved=teacher.seed();var data=(ObjectNode)saved.path("workspace").deepCopy();
        var chinese=data.path("subjects").get(0);
        data.set("subjects",Json.array().add(Json.object().put("id","z-science").put("name","科学")).add(chinese).add(Json.object().put("id","a-art").put("name","美术")));
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        assertEquals(List.of("z-science","chinese","a-art"),subjectIds(teacher.get()));
        for(var subject:saved.path("workspace").path("subjects"))assertFalse(subject.has("sortOrder"));
        data=(ObjectNode)saved.path("workspace").deepCopy();((ArrayNode)data.path("subjects")).add(Json.object().put("id","000-new").put("name","音乐"));
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        assertEquals(List.of("z-science","chinese","a-art","000-new"),subjectIds(teacher.get()));
        data=(ObjectNode)saved.path("workspace").deepCopy();var old=data.path("subjects");data.set("subjects",Json.array().add(old.get(2)).add(old.get(3)).add(old.get(0)).add(old.get(1)));
        saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        assertEquals(List.of("a-art","000-new","z-science","chinese"),subjectIds(teacher.get()));
        ((ObjectNode)data.path("profile")).put("school","更新学校");saved=teacher.json("PUT","/workspace",Json.object().put("revision",saved.path("revision").asLong()).set("workspace",data),200);
        assertEquals(List.of("a-art","000-new","z-science","chinese"),subjectIds(teacher.get()));
        teacher.json("POST","/subjects/z-science/delete",Json.object().put("revision",saved.path("revision").asLong()-1),409);
        saved=teacher.json("POST","/subjects/z-science/delete",Json.object().put("revision",saved.path("revision").asLong()),200);
        assertEquals(List.of("a-art","000-new","chinese"),subjectIds(teacher.get()));
        assertEquals(List.of("chinese","english","math"),subjectIds(other.get()));
        String owner=teacher.json("GET","/me",null,200).path("id").asText();
        workspaceService.database().update("UPDATE cs_subject SET payload=payload-'sortOrder' WHERE teacher_id=?",owner);
        var legacy=teacher.get();assertEquals(List.of("000-new","a-art","chinese"),subjectIds(legacy));
        var legacyData=(ObjectNode)legacy.path("workspace").deepCopy();var subjects=legacyData.path("subjects");legacyData.set("subjects",Json.array().add(subjects.get(2)).add(subjects.get(0)).add(subjects.get(1)));
        teacher.json("PUT","/workspace",Json.object().put("revision",legacy.path("revision").asLong()).set("workspace",legacyData),200);
        assertEquals(List.of("chinese","000-new","a-art"),subjectIds(teacher.get()));
    }
    static List<String> subjectIds(ObjectNode envelope){List<String> ids=new ArrayList<>();for(var subject:envelope.path("workspace").path("subjects"))ids.add(Json.text(subject,"id"));return ids;}
    static byte[] pptx()throws IOException{var buffer=new ByteArrayOutputStream();try(var zip=new ZipOutputStream(buffer)){zip.putNextEntry(new ZipEntry("[Content_Types].xml"));zip.write("<Types/>".getBytes(StandardCharsets.UTF_8));zip.closeEntry();zip.putNextEntry(new ZipEntry("ppt/presentation.xml"));zip.write("<p:presentation xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><p:sldIdLst><p:sldId id=\"256\"/><p:sldId id=\"257\"/></p:sldIdLst></p:presentation>".getBytes(StandardCharsets.UTF_8));zip.closeEntry();}return buffer.toByteArray();}
}
