package com.classspark;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.*;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import java.time.Clock;
import java.util.*;

@Service
public class WorkspaceService {
    final JdbcTemplate db; final Clock clock;
    public WorkspaceService(JdbcTemplate db,Clock clock){this.db=db;this.clock=clock;}
    public JdbcTemplate database(){return db;}
    public long now(){return clock.millis();}
    long lock(String owner){return db.queryForObject("SELECT revision FROM cs_workspace WHERE teacher_id=? FOR UPDATE",Long.class,owner);}
    void bump(String owner){db.update("UPDATE cs_workspace SET revision=revision+1,updated_at=? WHERE teacher_id=?",clock.millis(),owner);}
    @Transactional public ObjectNode get(String owner){lock(owner);settleDue(owner);return envelope(owner);}
    void settleDue(String owner){
        for(var match:rows("SELECT payload FROM cs_match WHERE teacher_id=? AND status='active'",owner)) if(MatchEngine.due(match,clock.millis())) {writeMatch(owner,MatchEngine.finish(match,clock.millis()),"completed");bump(owner);}
    }
    ObjectNode envelope(String owner){return Json.object().set("workspace",data(owner)).put("revision",db.queryForObject("SELECT revision FROM cs_workspace WHERE teacher_id=?",Long.class,owner)).put("serverTime",clock.millis());}
    ObjectNode data(String owner){
        ObjectNode data=Json.object().put("version",1);data.set("classes",array(rows("SELECT payload FROM cs_class WHERE teacher_id=? ORDER BY name,id",owner)));data.set("subjects",subjectRows(owner));data.set("students",array(rows("SELECT payload FROM cs_student WHERE teacher_id=? ORDER BY class_id,student_number,id",owner)));
        ArrayNode banks=Json.array();for(var bank:rows("SELECT payload FROM cs_bank WHERE teacher_id=? ORDER BY id",owner)){bank.set("questions",array(rows("SELECT payload FROM cs_question WHERE teacher_id=? AND bank_id=? ORDER BY position",owner,Json.text(bank,"id"))));banks.add(bank);}data.set("banks",banks);
        ObjectNode quotas=Json.object();db.query("SELECT class_id,subject_id,mode,maximum FROM cs_quota WHERE teacher_id=?",rs->{quotas.set(rs.getString(1)+":"+rs.getString(2),Json.object().put("mode",rs.getString(3)).put("limit",rs.getInt(4)));},owner);data.set("quotas",quotas);
        ObjectNode seats=Json.object();db.query("SELECT class_id,payload FROM cs_seat_plan WHERE teacher_id=?",rs->{seats.set(rs.getString(1),Json.parse(rs.getString(2)));},owner);data.set("seats",seats);
        data.set("profile",db.query("SELECT name,school FROM cs_teacher WHERE id=?",(r,n)->Json.object().put("name",r.getString(1)).put("school",r.getString(2)),owner).getFirst());
        ArrayNode matches=Json.array();for(var match:rows("SELECT payload,status FROM cs_match WHERE teacher_id=? ORDER BY created_at,id",owner)){if("active".equals(Json.text(match,"status")))data.set("activeMatch",match);else matches.add(match);}data.set("matches",matches);return data;
    }
    private ArrayNode subjectRows(String owner){
        var subjects=rows("SELECT payload FROM cs_subject WHERE teacher_id=? ORDER BY CASE WHEN payload->>'sortOrder' ~ '^[0-9]{1,6}$' THEN (payload->>'sortOrder')::integer ELSE 2147483647 END,id",owner);
        subjects.forEach(subject->subject.remove("sortOrder"));return array(subjects);
    }
    @Transactional public ObjectNode save(String owner,long revision,ObjectNode data){
        long current=lock(owner);if(current!=revision)throw ApiException.conflict("其他页面已修改数据，请刷新后重试");WorkspaceValidator.validate(data);
        Set<String> retained=new HashSet<>();for(var subject:data.path("subjects"))retained.add(Json.text(subject,"id"));
        for(String id:db.queryForList("SELECT id FROM cs_subject WHERE teacher_id=?",String.class,owner))if(!retained.contains(id))requireUnusedSubject(owner,id);
        reconcileDeletions(owner,data);replaceMetadata(owner,data);bump(owner);return envelope(owner);
    }
    // Also protect metadata PUTs, so older clients cannot bypass deletion rules.
    private Set<String> ids(JsonNode values){Set<String> result=new HashSet<>();for(var value:values)result.add(Json.text(value,"id"));return result;}
    private void reconcileDeletions(String owner,ObjectNode next){
        ObjectNode old=data(owner);Set<String> classes=ids(next.path("classes")),students=ids(next.path("students")),banks=ids(next.path("banks"));
        var active=old.path("activeMatch");
        if(active.isObject()){
            if(!classes.contains(Json.text(active,"classId")))throw ApiException.bad("这个班级正在比赛，请先结束或取消比赛");
            if(!banks.contains(Json.text(active,"bankId")))throw ApiException.bad("这个题库正在用于比赛，请先结束或取消比赛");
            for(var player:active.path("players"))if(!students.contains(Json.text(player,"studentId")))throw ApiException.bad("所选学生正在比赛，请先结束或取消比赛");
        }
        for(var c:old.path("classes"))if(!classes.contains(Json.text(c,"id"))){
            String id=Json.text(c,"id");
            for(var match:rows("SELECT payload FROM cs_match WHERE teacher_id=? AND class_id=?",owner,id)){
                match.put("className",Json.text(c,"name"));db.update("UPDATE cs_match SET payload=CAST(? AS jsonb) WHERE teacher_id=? AND id=?",Json.write(match),owner,Json.text(match,"id"));
            }
            db.update("DELETE FROM cs_courseware_progress WHERE teacher_id=? AND class_id=?",owner,id);
        }
        for(var b:old.path("banks"))if(!banks.contains(Json.text(b,"id"))){
            for(var document:rows("SELECT payload FROM cs_courseware WHERE teacher_id=? AND payload->>'bankId'=?",owner,Json.text(b,"id"))){
                document.put("bankId","").put("updatedAt",now()).put("serverVersion",document.path("serverVersion").asLong()+1);
                db.update("UPDATE cs_courseware SET payload=CAST(? AS jsonb),updated_at=? WHERE teacher_id=? AND id=?",Json.write(document),now(),owner,Json.text(document,"id"));
            }
        }
    }
    @Transactional public ObjectNode deleteSubject(String owner,String id,long revision){
        if(lock(owner)!=revision)throw ApiException.conflict("其他页面已修改数据，请刷新后重试");
        if(db.queryForObject("SELECT COUNT(*) FROM cs_subject WHERE teacher_id=? AND id=?",Long.class,owner,id)==0)throw ApiException.missing();
        if(db.queryForObject("SELECT COUNT(*) FROM cs_subject WHERE teacher_id=?",Long.class,owner)<=1)throw ApiException.bad("至少保留一个科目");
        requireUnusedSubject(owner,id);
        db.update("DELETE FROM cs_quota WHERE teacher_id=? AND subject_id=?",owner,id);
        db.update("DELETE FROM cs_subject WHERE teacher_id=? AND id=?",owner,id);
        bump(owner);return envelope(owner);
    }
    private void requireUnusedSubject(String owner,String id){
        if(db.queryForObject("SELECT COUNT(*) FROM cs_match WHERE teacher_id=? AND subject_id=? AND status='active'",Long.class,owner,id)>0)throw ApiException.bad("该科目有正在进行的比赛，不能删除");
        if(db.queryForObject("SELECT COUNT(*) FROM cs_bank WHERE teacher_id=? AND subject_id=?",Long.class,owner,id)>0)throw ApiException.bad("该科目下还有题库，请先处理题库后再删除");
        if(db.queryForObject("SELECT COUNT(*) FROM cs_match WHERE teacher_id=? AND subject_id=?",Long.class,owner,id)>0)throw ApiException.bad("该科目有历史比赛记录，需保留科目以查看历史积分");
        if(db.queryForObject("SELECT COUNT(*) FROM cs_courseware WHERE teacher_id=? AND payload->>'subjectId'=?",Long.class,owner,id)>0)throw ApiException.bad("该科目下还有课件（含回收站），请先调整课件所属科目或清理课件");
    }
    void replaceMetadata(String owner,ObjectNode data){
        for(String table:List.of("cs_question","cs_bank","cs_student","cs_class","cs_subject","cs_quota","cs_seat_plan"))db.update("DELETE FROM "+table+" WHERE teacher_id=?",owner);
        for(var c:data.path("classes"))db.update("INSERT INTO cs_class(teacher_id,id,name,payload) VALUES(?,?,?,CAST(? AS jsonb))",owner,Json.text(c,"id"),Json.text(c,"name"),Json.write(c));
        int subjectPosition=0;for(var s:data.path("subjects")){ObjectNode subject=(ObjectNode)s.deepCopy();subject.put("sortOrder",subjectPosition++);db.update("INSERT INTO cs_subject(teacher_id,id,payload) VALUES(?,?,CAST(? AS jsonb))",owner,Json.text(s,"id"),Json.write(subject));}
        for(var s:data.path("students"))db.update("INSERT INTO cs_student(teacher_id,id,class_id,student_number,payload) VALUES(?,?,?,?,CAST(? AS jsonb))",owner,Json.text(s,"id"),Json.text(s,"classId"),Json.text(s,"number"),Json.write(s));
        for(var b:data.path("banks")){ObjectNode bank=(ObjectNode)b.deepCopy();bank.remove("questions");db.update("INSERT INTO cs_bank(teacher_id,id,subject_id,payload) VALUES(?,?,?,CAST(? AS jsonb))",owner,Json.text(b,"id"),Json.text(b,"subjectId"),Json.write(bank));int index=0;for(var q:b.path("questions"))db.update("INSERT INTO cs_question(teacher_id,bank_id,id,position,payload) VALUES(?,?,?,?,CAST(? AS jsonb))",owner,Json.text(b,"id"),Json.text(q,"id"),index++,Json.write(q));}
        for(var q:data.path("quotas").properties()){String[] ids=q.getKey().split(":");db.update("INSERT INTO cs_quota(teacher_id,class_id,subject_id,mode,maximum) VALUES(?,?,?,?,?)",owner,ids[0],ids[1],Json.text(q.getValue(),"mode"),q.getValue().path("limit").asInt());}
        for(var s:data.path("seats").properties())db.update("INSERT INTO cs_seat_plan(teacher_id,class_id,payload) VALUES(?,?,CAST(? AS jsonb))",owner,s.getKey(),Json.write(s.getValue()));
        db.update("UPDATE cs_teacher SET name=?,school=? WHERE id=?",Json.text(data.path("profile"),"name"),Json.text(data.path("profile"),"school"),owner);
    }
    @Transactional public ObjectNode reset(String owner,long revision){
        if(lock(owner)!=revision)throw ApiException.conflict("数据已更新，请刷新后重试");ObjectNode current=data(owner);current.set("classes",Json.array());current.set("students",Json.array());current.set("banks",Json.array());current.set("quotas",Json.object());current.set("seats",Json.object());
        replaceMetadata(owner,current);db.update("DELETE FROM cs_match_event WHERE teacher_id=?",owner);db.update("DELETE FROM cs_match WHERE teacher_id=?",owner);bump(owner);return envelope(owner);
    }
    List<ObjectNode> rows(String sql,Object...args){return db.query(sql,(r,n)->Json.parse(r.getString("payload")),args);}
    static ArrayNode array(List<ObjectNode> nodes){ArrayNode result=Json.array();nodes.forEach(result::add);return result;}
    void writeMatch(String owner,ObjectNode match,String status){match.put("status",status);db.update("INSERT INTO cs_match(teacher_id,id,class_id,subject_id,status,created_at,payload) VALUES(?,?,?,?,?,?,CAST(? AS jsonb)) ON CONFLICT(teacher_id,id) DO UPDATE SET status=EXCLUDED.status,created_at=EXCLUDED.created_at,payload=EXCLUDED.payload",owner,Json.text(match,"id"),Json.text(match,"classId"),Json.text(match,"subjectId"),status,match.path("createdAt").asLong(match.path("startedAt").asLong()),Json.write(match));}
}
