package com.classspark;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.*;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

public final class MatchEngine {
    public static String week(long time){return Instant.ofEpochMilli(time).atZone(ZoneOffset.ofHours(8)).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString();}
    public static boolean due(JsonNode match,long now){return now>=match.path("startedAt").asLong()+match.path("duration").asLong() || (match.path("players").size()==2&&match.path("players").get(0).has("finishedAt")&&match.path("players").get(1).has("finishedAt"));}
    public static ObjectNode start(ObjectNode workspace,ObjectNode request,long now){
        String classId=Json.id(request,"classId"),subjectId=Json.id(request,"subjectId"),bankId=Json.id(request,"bankId");int count=Json.integer(request,"count",1,100),duration=Json.integer(request,"duration",10000,1800000);
        if(find(workspace.path("classes"),classId).path("archived").asBoolean())throw ApiException.bad("班级已归档");find(workspace.path("subjects"),subjectId);
        var bank=find(workspace.path("banks"),bankId);if(!subjectId.equals(Json.text(bank,"subjectId"))||bank.path("questions").size()<count)throw ApiException.bad("题库科目不符或题目不足");
        var ids=Json.list(request,"studentIds",2);if(ids.size()!=2||ids.get(0).equals(ids.get(1)))throw ApiException.bad("请选择两名不同的学生");
        JsonNode quota=request.path("quota");String mode=Json.text(quota,"mode");if(!Set.of("unlimited","matches","losses").contains(mode))throw ApiException.bad("参赛规则不正确");int limit=Json.integer(quota,"limit",1,100);
        var standings=standings(workspace,classId,subjectId,week(now));ArrayNode players=Json.array();List<JsonNode> questions=new ArrayList<>();bank.path("questions").forEach(questions::add);Collections.shuffle(questions);questions=questions.subList(0,count);
        for(var studentId:ids){if(!studentId.isString())throw ApiException.bad("学生标识不正确");var student=find(workspace.path("students"),studentId.asText());if(!classId.equals(Json.text(student,"classId"))||student.path("archived").asBoolean())throw ApiException.bad("请选择本班在读学生");
            var row=standings.stream().filter(s->Json.text(s.path("student"),"id").equals(studentId.asText())).findFirst().orElseThrow(ApiException::missing);
            if(mode.equals("matches")&&row.path("played").asInt()>=limit||mode.equals("losses")&&row.path("losses").asInt()>=limit)throw ApiException.bad("学生已达到本周参赛限制");
            ObjectNode player=Json.object().put("studentId",studentId.asText()).put("name",Json.text(student,"name")).put("number",Json.text(student,"number")).put("avatar",student.path("avatar").asInt());
            ArrayNode randomized=Json.array();List<JsonNode> ordered=new ArrayList<>(questions);Collections.shuffle(ordered);
            for(var q:ordered){ObjectNode copy=(ObjectNode)q.deepCopy();List<Integer> indexes=new ArrayList<>();for(int i=0;i<q.path("options").size();i++)indexes.add(i);Collections.shuffle(indexes);ArrayNode options=Json.array();indexes.forEach(i->options.add(q.path("options").get(i)));copy.set("options",options);copy.put("answer",indexes.indexOf(q.path("answer").asInt()));randomized.add(copy);}
            player.set("questions",randomized);player.set("answers",Json.array());players.add(player);
        }
        ObjectNode match=Json.object().put("id",Json.id(request,"requestId")).put("classId",classId).put("subjectId",subjectId).put("bankId",bankId).put("bankName",Json.text(bank,"name")).put("count",count).put("duration",duration).put("startedAt",now).put("status","active");match.set("players",players);if(request.path("coursewareContext").isObject())match.set("coursewareContext",request.path("coursewareContext").deepCopy());return match;
    }
    public static void answer(ObjectNode match,JsonNode request,long now){
        int side=Json.integer(request,"side",0,1);String questionId=Json.id(request,"questionId");ObjectNode player=(ObjectNode)match.path("players").get(side);ArrayNode answers=(ArrayNode)player.path("answers");
        if(player.has("finishedAt")||now>=match.path("startedAt").asLong()+match.path("duration").asLong()||answers.size()>=match.path("count").asInt())return;
        var current=player.path("questions").get(answers.size());if(!questionId.equals(Json.text(current,"id")))return;int choice=Json.integer(request,"choice",0,current.path("options").size()-1);
        answers.add(Json.object().put("questionId",questionId).put("choice",choice).put("at",now));if(answers.size()==match.path("count").asInt())player.put("finishedAt",now);
    }
    public static ObjectNode finish(ObjectNode active,long now){
        ObjectNode record=active.deepCopy();ArrayNode players=(ArrayNode)record.path("players");int count=record.path("count").asInt();long duration=record.path("duration").asLong(),start=record.path("startedAt").asLong();
        for(var node:players){ObjectNode player=(ObjectNode)node;int correct=0;for(var answer:player.path("answers")){var q=find(player.path("questions"),Json.text(answer,"questionId"));if(answer.path("choice").asInt()==q.path("answer").asInt())correct++;}int wrong=player.path("answers").size()-correct,unanswered=count-player.path("answers").size();player.put("correct",correct).put("wrong",wrong).put("unanswered",unanswered).put("score",correct*10-(wrong+unanswered)*5).put("elapsed",player.has("finishedAt")?Math.clamp(player.path("finishedAt").asLong()-start,0,duration):duration);}
        var left=players.get(0);var right=players.get(1);Integer winner=null;
        if(left.path("score").asInt()!=right.path("score").asInt())winner=left.path("score").asInt()>right.path("score").asInt()?0:1;
        else if(left.path("elapsed").asLong()!=right.path("elapsed").asLong())winner=left.path("elapsed").asLong()<right.path("elapsed").asLong()?0:1;
        if(winner==null)record.putNull("winner");else record.put("winner",winner);
        long finished=players.get(0).has("finishedAt")&&players.get(1).has("finishedAt")?Math.max(players.get(0).path("finishedAt").asLong(),players.get(1).path("finishedAt").asLong()):now;
        record.put("status","completed").put("createdAt",Math.min(Math.min(finished,start+duration),now));return record;
    }
    public static List<ObjectNode> standings(ObjectNode workspace,String classId,String subjectId,String week){
        Map<String,ObjectNode> map = new LinkedHashMap<>();
        for (var student : workspace.path("students")) {
            if (!classId.equals(Json.text(student, "classId"))) continue;
            ObjectNode row = Json.object().put("points", 0).put("played", 0).put("wins", 0).put("losses", 0).put("draws", 0);
            row.set("student", student);
            if (subjectId == null) row.set("subjectPoints", Json.object());
            map.put(Json.text(student, "id"), row);
        }
        List<JsonNode> matches = new ArrayList<>();
        for (var match : workspace.path("matches")) {
            if ("completed".equals(Json.text(match, "status")) && classId.equals(Json.text(match, "classId"))
                && (subjectId == null || subjectId.equals(Json.text(match, "subjectId")))
                && week(match.path("createdAt").asLong()).equals(week)) matches.add(match);
        }
        matches.sort(Comparator.comparingLong((JsonNode m) -> m.path("createdAt").asLong()).thenComparing(m -> Json.text(m, "id")));
        for (var match : matches) {
            String subject = Json.text(match, "subjectId");
            for (int side = 0; side < 2; side++) {
                ObjectNode row = map.get(Json.text(match.path("players").get(side), "studentId"));
                if (row == null) continue;
                row.put("played", row.path("played").asInt() + 1);
                boolean draw = match.path("winner").isNull();
                boolean win = !draw && match.path("winner").asInt() == side;
                String result = draw ? "draws" : win ? "wins" : "losses";
                row.put(result, row.path(result).asInt() + 1);
                // Apply the floor within the subject before updating the class total.
                int total = row.path("points").asInt();
                int previous = subjectId == null ? row.path("subjectPoints").path(subject).asInt(0) : total;
                int points = Math.max(0, previous + (draw ? 0 : win ? 10 : -5));
                if (subjectId == null) ((ObjectNode) row.path("subjectPoints")).put(subject, points);
                row.put("points", total + points - previous);
            }
        }
        List<ObjectNode> rows = new ArrayList<>(map.values());
        rows.removeIf(row -> row.path("student").path("archived").asBoolean() && row.path("played").asInt() == 0);
        rows.sort(Comparator.comparingInt((ObjectNode r) -> -r.path("points").asInt())
            .thenComparing(r -> r.path("played").asInt() == 0)
            .thenComparing(r -> Json.text(r.path("student"), "number")));
        int rank = 0;
        for (int i = 0; i < rows.size(); i++) {
            var row = rows.get(i);
            if (i == 0 || rows.get(i - 1).path("points").asInt() != row.path("points").asInt()) rank = i + 1;
            row.put("rank", row.path("played").asInt() == 0 ? 0 : rank);
        }
        return rows;
    }
    static ObjectNode find(JsonNode nodes,String id){for(var node:nodes)if(id.equals(Json.text(node,"id")))return (ObjectNode)node;throw ApiException.bad("关联记录不存在");}
    private MatchEngine(){}
}
