package com.classspark;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import java.util.function.Predicate;

@Service
public class DeletionService {
    final WorkspaceService workspace;
    public DeletionService(WorkspaceService workspace){this.workspace=workspace;}
    private ObjectNode current(String owner,long revision){
        if(workspace.lock(owner)!=revision)throw ApiException.conflict("其他页面已修改数据，请刷新后重试");
        return workspace.data(owner);
    }
    private Set<String> selected(ObjectNode body,String key,int maximum){
        var list=Json.list(body,key,maximum);Set<String> ids=new HashSet<>();
        for(var id:list){if(!id.isString()||!id.asText().matches("[a-zA-Z0-9_-]{1,80}"))throw ApiException.bad("所选内容格式不正确");ids.add(id.asText());}
        if(ids.isEmpty())throw ApiException.bad("请先选择要删除的内容");return ids;
    }
    private ArrayNode keep(JsonNode values,Predicate<JsonNode> predicate){ArrayNode result=Json.array();for(var value:values)if(predicate.test(value))result.add(value);return result;}
    @Transactional public ObjectNode students(String owner,ObjectNode body){
        long revision=body.path("revision").asLong(-1);var data=current(owner,revision);String classId=Json.id(body,"classId");var ids=selected(body,"studentIds",10000);
        Set<String> available=new HashSet<>();for(var student:data.path("students"))if(classId.equals(Json.text(student,"classId")))available.add(Json.text(student,"id"));
        if(!available.containsAll(ids))throw ApiException.bad("部分学生不属于当前班级或已被删除，请刷新后重试");
        data.set("students",keep(data.path("students"),s->!ids.contains(Json.text(s,"id"))));
        for(var plan:data.path("seats").properties()){
            ObjectNode assignments=(ObjectNode)plan.getValue().path("assignments");
            for(var entry:new ArrayList<>(assignments.properties()))if(ids.contains(entry.getValue().asText()))assignments.remove(entry.getKey());
            ((ObjectNode)plan.getValue()).set("locked",keep(plan.getValue().path("locked"),i->assignments.has(String.valueOf(i.asInt()))));
        }
        return workspace.save(owner,revision,data);
    }
    @Transactional public ObjectNode schoolClass(String owner,String id,long revision){
        var data=current(owner,revision);boolean exists=false;for(var c:data.path("classes"))if(id.equals(Json.text(c,"id")))exists=true;if(!exists)throw ApiException.missing();
        data.set("classes",keep(data.path("classes"),c->!id.equals(Json.text(c,"id"))));
        data.set("students",keep(data.path("students"),s->!id.equals(Json.text(s,"classId"))));
        ((ObjectNode)data.path("seats")).remove(id);
        ObjectNode quotas=(ObjectNode)data.path("quotas");for(var key:new ArrayList<>(quotas.propertyNames()))if(key.startsWith(id+":"))quotas.remove(key);
        return workspace.save(owner,revision,data);
    }
    @Transactional public ObjectNode bank(String owner,String id,long revision){
        var data=current(owner,revision);boolean exists=false;for(var b:data.path("banks"))if(id.equals(Json.text(b,"id")))exists=true;if(!exists)throw ApiException.missing();
        data.set("banks",keep(data.path("banks"),b->!id.equals(Json.text(b,"id"))));return workspace.save(owner,revision,data);
    }
    @Transactional public ObjectNode questions(String owner,String id,ObjectNode body){
        long revision=body.path("revision").asLong(-1);var data=current(owner,revision);var ids=selected(body,"questionIds",5000);ObjectNode bank=null;
        for(var b:data.path("banks"))if(id.equals(Json.text(b,"id")))bank=(ObjectNode)b;if(bank==null)throw ApiException.missing();
        Set<String> available=new HashSet<>();for(var q:bank.path("questions"))available.add(Json.text(q,"id"));
        if(!available.containsAll(ids))throw ApiException.bad("部分题目不属于当前题库或已被删除，请刷新后重试");
        bank.set("questions",keep(bank.path("questions"),q->!ids.contains(Json.text(q,"id"))));bank.put("updatedAt",workspace.now());
        return workspace.save(owner,revision,data);
    }
}
