package com.classspark;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;
import java.util.*;

public final class WorkspaceValidator {
    static final int MIN_OPTIONS=2,MAX_OPTIONS=26;
    public static void validate(ObjectNode data) {
        if(Json.write(data).length()>10*1024*1024)throw ApiException.bad("教学数据超过 10 MB，请拆分题库");
        var classes=Json.list(data,"classes",200);var subjects=Json.list(data,"subjects",100);var students=Json.list(data,"students",10000);var banks=Json.list(data,"banks",500);
        if(subjects.isEmpty())throw ApiException.bad("至少保留一个科目");
        Set<String> classIds=unique(classes),subjectIds=unique(subjects);unique(students);unique(banks);
        Set<String> names=new HashSet<>(),numbers=new HashSet<>();Map<String,String> studentClasses=new HashMap<>();
        for(var c:classes) { if(!names.add(Json.required(c,"name",40)))throw ApiException.bad("班级名称重复");limited(c,"description",120); }
        for(var s:subjects) {Json.required(s,"name",20);limited(s,"icon",20);limited(s,"color",20);}
        for(var s:students){String classId=Json.id(s,"classId"); if(!classIds.contains(classId))throw ApiException.bad("学生所属班级不存在");Json.required(s,"name",60);String number=Json.required(s,"number",40);if(!numbers.add(classId+":"+number))throw ApiException.bad("班内学号重复");Json.integer(s,"avatar",0,1000);studentClasses.put(Json.text(s,"id"),classId);}
        int questionCount=0;
        for(var bank:banks){if(!subjectIds.contains(Json.id(bank,"subjectId")))throw ApiException.bad("题库科目不存在");Json.required(bank,"name",100);limited(bank,"description",300);var questions=Json.list(bank,"questions",5000);questionCount+=questions.size();unique(questions);for(var q:questions){Json.required(q,"text",1000);var options=Json.list(q,"options",MAX_OPTIONS);if(options.size()<MIN_OPTIONS)throw ApiException.bad("每道题需要 2～26 个选项");Set<String> seen=new HashSet<>();for(var option:options){if(!option.isString()||option.asText().isBlank()||option.asText().length()>300||!seen.add(option.asText().trim()))throw ApiException.bad("选项不能为空或重复");}Json.integer(q,"answer",0,options.size()-1);limited(q,"explanation",2000);}}
        if(questionCount>20000)throw ApiException.bad("题目总数不能超过 20000");
        if(!data.path("quotas").isObject()||!data.path("seats").isObject())throw ApiException.bad("规则或座位表格式不正确");
        for(var entry:data.path("quotas").properties()){String[] ids=entry.getKey().split(":",-1);if(ids.length!=2||!classIds.contains(ids[0])||!subjectIds.contains(ids[1]))throw ApiException.bad("参赛规则的班级或科目不存在");String mode=Json.text(entry.getValue(),"mode");if(!Set.of("unlimited","matches","losses").contains(mode))throw ApiException.bad("参赛规则不正确");Json.integer(entry.getValue(),"limit",1,100);}
        for(var entry:data.path("seats").properties()){
            if(!classIds.contains(entry.getKey()))throw ApiException.bad("座位表班级不存在");var plan=entry.getValue();int rows=Json.integer(plan,"rows",1,20),cols=Json.integer(plan,"cols",1,20),total=rows*cols;
            Set<Integer> blocked=indices(Json.list(plan,"blocked",total),total),locked=indices(Json.list(plan,"locked",total),total);indices(Json.list(plan,"aisles",cols),cols);
            if(!plan.path("assignments").isObject())throw ApiException.bad("座位分配不正确");Set<String> seated=new HashSet<>();
            for(var assignment:plan.path("assignments").properties()) {int index;try{index=Integer.parseInt(assignment.getKey());}catch(Exception e){throw ApiException.bad("座位编号不正确");}String student=assignment.getValue().asText();if(index<0||index>=total||blocked.contains(index)||!entry.getKey().equals(studentClasses.get(student))||!seated.add(student))throw ApiException.bad("座位重复、学生班级不符或座位不可用");}
            for(int position:locked)if(blocked.contains(position)||!plan.path("assignments").has(String.valueOf(position)))throw ApiException.bad("锁定座位必须已有学生");
        }
        Json.required(data.path("profile"),"name",30);limited(data.path("profile"),"school",80);
    }
    static void limited(JsonNode node,String field,int max){if(node.has(field)&&(!node.path(field).isString()||node.path(field).asText().length()>max))throw ApiException.bad("字段过长或格式不正确："+field);}
    private static Set<String> unique(Iterable<JsonNode> nodes){Set<String> ids=new HashSet<>();for(var node:nodes)if(!ids.add(Json.id(node,"id")))throw ApiException.bad("重复的记录标识");return ids;}
    private static Set<Integer> indices(Iterable<JsonNode> nodes,int max){Set<Integer> values=new HashSet<>();for(var n:nodes)if(!n.isIntegralNumber()||n.asInt()<0||n.asInt()>=max||!values.add(n.asInt()))throw ApiException.bad("座位或过道编号不正确");return values;}
    private WorkspaceValidator(){}
}
