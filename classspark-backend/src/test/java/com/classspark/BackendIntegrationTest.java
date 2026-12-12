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
    @Test void coursewareFilePersistenceVersionIsolationAndTenantAccess()throws Exception{
        Client teacher=new Client().account(),other=new Client().account();teacher.seed();var doc=Json.object().put("id","lesson1").put("revision","v1").put("name","课件").put("subjectId","chinese").put("bankId","b1").put("description","").put("grade","").put("unit","").put("favorite",false);
        byte[] pptx=pptx();var stored=teacher.upload("lesson1",doc,"lesson.pptx",pptx,200);assertEquals(2,stored.path("pageCount").asInt());assertEquals(pptx.length,stored.path("size").asLong());assertArrayEquals(pptx,teacher.call("GET","/courseware/lesson1/file?revision=v1",null,200).body());other.call("GET","/courseware/lesson1/file?revision=v1",null,404);
        teacher.call("PUT","/courseware/lesson1/progress",Json.write(Json.object().put("revision","v1").put("classId","c1").put("page",1)),204);var progress=teacher.json("GET","/courseware/lesson1/progress?revision=v1&classId=c1",null,200);assertEquals(1,progress.path("page").asInt());assertEquals(0,teacher.call("GET","/courseware/lesson1/progress?revision=v1&classId=c2",null,200).body().length);
        var replaced=stored.deepCopy().put("revision","v2");teacher.upload("lesson1",replaced,"bad.pptx",new byte[]{1,2,3},400);assertEquals("v1",teacher.json("GET","/courseware/lesson1",null,200).path("revision").asText());var newer=teacher.upload("lesson1",replaced,"lesson.pptx",pptx,200);assertEquals(0,teacher.call("GET","/courseware/lesson1/progress?revision=v2&classId=c1",null,200).body().length);
        teacher.upload("lesson1",newer.deepCopy().put("trashedAt",clock.now),null,null,200);teacher.call("DELETE","/courseware/lesson1",null,204);teacher.call("GET","/courseware/lesson1/file?revision=v1",null,404);
    }
    static byte[] pptx()throws IOException{var buffer=new ByteArrayOutputStream();try(var zip=new ZipOutputStream(buffer)){zip.putNextEntry(new ZipEntry("[Content_Types].xml"));zip.write("<Types/>".getBytes(StandardCharsets.UTF_8));zip.closeEntry();zip.putNextEntry(new ZipEntry("ppt/presentation.xml"));zip.write("<p:presentation xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\"><p:sldIdLst><p:sldId id=\"256\"/><p:sldId id=\"257\"/></p:sldIdLst></p:presentation>".getBytes(StandardCharsets.UTF_8));zip.closeEntry();}return buffer.toByteArray();}
}
