package com.classspark;

import tools.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MatchService {
    final WorkspaceService workspace;
    public MatchService(WorkspaceService workspace){this.workspace=workspace;}
    @Transactional public ObjectNode start(String owner,ObjectNode request){
        workspace.lock(owner);workspace.settleDue(owner);String requestId=Json.id(request,"requestId");
        if(!workspace.rows("SELECT payload FROM cs_match WHERE teacher_id=? AND id=?",owner,requestId).isEmpty())return workspace.envelope(owner);
        ObjectNode data=workspace.data(owner);if(data.has("activeMatch"))throw ApiException.conflict("已有比赛正在进行");
        if(request.path("revision").asLong(-1)!=workspace.database().queryForObject("SELECT revision FROM cs_workspace WHERE teacher_id=?",Long.class,owner))throw ApiException.conflict("教学数据已更新，请刷新后重试");
        if(request.has("coursewareContext")){var context=request.path("coursewareContext");String id=Json.id(context,"coursewareId"),revision=Json.id(context,"revision");var docs=workspace.rows("SELECT payload FROM cs_courseware WHERE teacher_id=? AND id=? AND revision=? AND trashed_at IS NULL",owner,id,revision);if(docs.isEmpty()||!Json.text(context,"classId").equals(Json.text(request,"classId"))||context.path("page").asInt(-1)<0||context.path("page").asInt()>=docs.getFirst().path("pageCount").asInt())throw ApiException.bad("课件上下文无效");}
        ObjectNode match=MatchEngine.start(data,request,workspace.now());var quota=request.path("quota");workspace.database().update("INSERT INTO cs_quota(teacher_id,class_id,subject_id,mode,maximum) VALUES(?,?,?,?,?) ON CONFLICT(teacher_id,class_id,subject_id) DO UPDATE SET mode=EXCLUDED.mode,maximum=EXCLUDED.maximum",owner,Json.text(request,"classId"),Json.text(request,"subjectId"),Json.text(quota,"mode"),quota.path("limit").asInt());
        workspace.writeMatch(owner,match,"active");workspace.bump(owner);event(owner,requestId,"start","");return workspace.envelope(owner);
    }
    @Transactional public ObjectNode answer(String owner,String id,ObjectNode request){
        workspace.lock(owner);ObjectNode match=get(owner,id);if(!"active".equals(Json.text(match,"status")))return workspace.envelope(owner);
        MatchEngine.answer(match,request,workspace.now());boolean due=MatchEngine.due(match,workspace.now());workspace.writeMatch(owner,due?MatchEngine.finish(match,workspace.now()):match,due?"completed":"active");workspace.bump(owner);return workspace.envelope(owner);
    }
    @Transactional public ObjectNode finish(String owner,String id){workspace.lock(owner);ObjectNode match=get(owner,id);if(!"active".equals(Json.text(match,"status")))return workspace.envelope(owner);if(!MatchEngine.due(match,workspace.now()))throw ApiException.conflict("比赛尚未结束");workspace.writeMatch(owner,MatchEngine.finish(match,workspace.now()),"completed");workspace.bump(owner);event(owner,id,"finish","");return workspace.envelope(owner);}
    @Transactional public ObjectNode cancel(String owner,String id){workspace.lock(owner);ObjectNode match=get(owner,id);if(!"active".equals(Json.text(match,"status")))return workspace.envelope(owner);match=MatchEngine.finish(match,workspace.now());match.put("reason","老师中途取消");workspace.writeMatch(owner,match,"cancelled");workspace.bump(owner);event(owner,id,"cancel","老师中途取消");return workspace.envelope(owner);}
    @Transactional public ObjectNode revoke(String owner,String id,ObjectNode request){workspace.lock(owner);ObjectNode match=get(owner,id);if("revoked".equals(Json.text(match,"status")))return workspace.envelope(owner);if(!"completed".equals(Json.text(match,"status")))throw ApiException.bad("只能撤销已完成的比赛");String reason=Json.required(request,"reason",500);match.put("reason",reason);workspace.writeMatch(owner,match,"revoked");workspace.bump(owner);event(owner,id,"revoke",reason);return workspace.envelope(owner);}
    ObjectNode get(String owner,String id){return workspace.rows("SELECT payload FROM cs_match WHERE teacher_id=? AND id=?",owner,id).stream().findFirst().orElseThrow(ApiException::missing);}
    private void event(String owner,String id,String action,String reason){workspace.database().update("INSERT INTO cs_match_event(teacher_id,match_id,action,reason,created_at) VALUES(?,?,?,?,?)",owner,id,action,reason,workspace.now());}
}
