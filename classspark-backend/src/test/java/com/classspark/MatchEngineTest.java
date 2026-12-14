package com.classspark;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.node.*;
import java.time.Instant;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class MatchEngineTest {
    static final long NOW=Instant.parse("2026-12-07T00:00:00Z").toEpochMilli();
    @Test void sameQuestionsAndAnswerMapping(){var match=MatchEngine.start(Fixtures.workspace(),Fixtures.start(),NOW);Set<String> left=new HashSet<>(),right=new HashSet<>();for(int side=0;side<2;side++)for(var q:match.path("players").get(side).path("questions")){(side==0?left:right).add(Json.text(q,"id"));assertEquals("正确",q.path("options").get(q.path("answer").asInt()).asText());}assertEquals(left,right);}
    @Test void duplicateAndLateAnswersIgnored(){var match=MatchEngine.start(Fixtures.workspace(),Fixtures.start(),NOW);var q=match.path("players").get(0).path("questions").get(0);var answer=Json.object().put("side",0).put("questionId",Json.text(q,"id")).put("choice",q.path("answer").asInt());MatchEngine.answer(match,answer,NOW+20);MatchEngine.answer(match,answer,NOW+21);assertEquals(1,match.path("players").get(0).path("answers").size());var other=match.path("players").get(1).path("questions").get(0);MatchEngine.answer(match,Json.object().put("side",1).put("questionId",Json.text(other,"id")).put("choice",0),NOW+10000);assertEquals(0,match.path("players").get(1).path("answers").size());}
    @Test void unansweredPenaltiesAndDraw(){var active=MatchEngine.start(Fixtures.workspace(),Fixtures.start(),NOW);var record=MatchEngine.finish(active,NOW+10000);assertEquals(-10,record.path("players").get(0).path("score").asInt());assertTrue(record.path("winner").isNull());assertEquals(NOW+10000,record.path("createdAt").asLong());}
    @Test void sameScoreUsesElapsedAndPreservesContext(){var request=Fixtures.start();request.put("count",1);request.set("coursewareContext",Json.object().put("page",3));var active=MatchEngine.start(Fixtures.workspace(),request,NOW);for(int side=0;side<2;side++){var q=active.path("players").get(side).path("questions").get(0);MatchEngine.answer(active,Json.object().put("side",side).put("questionId",Json.text(q,"id")).put("choice",q.path("answer").asInt()),NOW+100+side*10);}var result=MatchEngine.finish(active,NOW+1000);assertEquals(0,result.path("winner").asInt());assertEquals(3,result.path("coursewareContext").path("page").asInt());assertEquals(NOW+110,result.path("createdAt").asLong());}
    @Test void rankingFloorAndRevocation(){var workspace=Fixtures.workspace();var request=Fixtures.start();request.put("count",1);var active=MatchEngine.start(workspace,request,NOW);var record=MatchEngine.finish(active,NOW+10000);record.put("winner",0);((ArrayNode)workspace.path("matches")).add(record);var rows=MatchEngine.standings(workspace,"c1","chinese",MatchEngine.week(NOW));assertEquals(10,rows.get(0).path("points").asInt());assertEquals(0,rows.get(1).path("points").asInt());record.put("status","revoked");assertTrue(MatchEngine.standings(workspace,"c1","chinese",MatchEngine.week(NOW)).stream().allMatch(r->r.path("played").asInt()==0));}
    @Test void totalSumsWeeklySubjectScoresAfterApplyingEachFloor() {
        var workspace = Fixtures.workspace();
        var matches = (ArrayNode) workspace.path("matches");
        var result = MatchEngine.finish(MatchEngine.start(workspace, Fixtures.start(), NOW), NOW + 10000);
        matches.add(result.deepCopy().put("winner", 0));
        matches.add(result.deepCopy().put("subjectId", "english").put("createdAt", NOW + 11000).put("winner", 1));
        matches.add(result.deepCopy().put("winner", 1).put("createdAt", NOW - 86400000));
        matches.add(result.deepCopy().put("winner", 1).put("classId", "c2"));
        matches.add(result.deepCopy().put("winner", 1).put("status", "cancelled"));
        matches.add(result.deepCopy().put("createdAt", NOW + 12000));
        var week = MatchEngine.week(NOW);
        var tied = MatchEngine.standings(workspace, "c1", null, week);
        for (var row : tied) {
            assertEquals(10, row.path("points").asInt());
            assertEquals(1, row.path("rank").asInt());
            assertEquals(3, row.path("played").asInt());
            assertEquals(1, row.path("draws").asInt());
        }
        var last = result.deepCopy().put("subjectId", "english").put("createdAt", NOW + 13000).put("winner", 0);
        matches.add(last);
        var rows = MatchEngine.standings(workspace, "c1", null, week);
        assertEquals(20, rows.get(0).path("points").asInt());
        assertEquals(10, rows.get(0).path("subjectPoints").path("english").asInt());
        assertEquals(5, rows.get(1).path("points").asInt());
        assertEquals(2, rows.get(1).path("rank").asInt());
        last.put("status", "revoked");
        assertEquals(tied, MatchEngine.standings(workspace, "c1", null, week));
    }
    @Test void weeklyBoundaryUtc8(){assertEquals("2026-11-30",MatchEngine.week(Instant.parse("2026-12-06T15:59:59Z").toEpochMilli()));assertEquals("2026-12-07",MatchEngine.week(Instant.parse("2026-12-06T16:00:00Z").toEpochMilli()));}
    @Test void validationRejectsDuplicateNumbersAndForeignSeats(){var data=Fixtures.workspace();((ObjectNode)data.path("students").get(1)).put("number","001");assertThrows(ApiException.class,()->WorkspaceValidator.validate(data));var seats=Fixtures.workspace();((ObjectNode)seats.path("seats")).set("c2",Json.parse(""" 
        {"rows":1,"cols":2,"aisles":[],"blocked":[],"locked":[],"assignments":{"0":"s1"}}
        """));assertThrows(ApiException.class,()->WorkspaceValidator.validate(seats));}
    @Test void quotaAppliedOnServer(){var data=Fixtures.workspace();var active=MatchEngine.start(data,Fixtures.start(),NOW);var record=MatchEngine.finish(active,NOW+10000);((ArrayNode)data.path("matches")).add(record);var request=Fixtures.start();((ObjectNode)request.path("quota")).put("mode","matches").put("limit",1);assertThrows(ApiException.class,()->MatchEngine.start(data,request,NOW+20000));}
    @Test void variableOptionsPreserveAnswersAndValidateChoiceAgainstCurrentQuestion(){
        var data=Fixtures.workspace();var questions=(ArrayNode)data.path("banks").get(0).path("questions");
        ((ObjectNode)questions.get(0)).set("options",Json.array().add("正确").add("错误"));
        ((ObjectNode)questions.get(1)).set("options",Json.array().add("正确").add("错误一").add("错误二").add("错误三").add("错误四").add("错误五"));
        WorkspaceValidator.validate(data);var match=MatchEngine.start(data,Fixtures.start(),NOW);
        for(int side=0;side<2;side++){
            Set<Integer> counts=new HashSet<>();
            for(var q:match.path("players").get(side).path("questions")){
                counts.add(q.path("options").size());assertEquals("正确",q.path("options").get(q.path("answer").asInt()).asText());
                var invalid=Json.object().put("side",side).put("questionId",Json.text(q,"id")).put("choice",q.path("options").size());
                assertThrows(ApiException.class,()->MatchEngine.answer(match,invalid,NOW+10));
                MatchEngine.answer(match,Json.object().put("side",side).put("questionId",Json.text(q,"id")).put("choice",q.path("answer").asInt()),NOW+20);
            }
            assertEquals(Set.of(2,6),counts);
        }
        var result=MatchEngine.finish(match,NOW+30);assertEquals(20,result.path("players").get(0).path("score").asInt());assertTrue(result.path("winner").isNull());
    }
    @Test void variableOptionsAllowUpperLimitAndRejectMissingDuplicateOrOutOfRangeChoices(){
        for(int count:List.of(2,3,6,26)){
            var data=Fixtures.workspace();var q=(ObjectNode)data.path("banks").get(0).path("questions").get(0);ArrayNode options=Json.array();
            for(int i=0;i<count;i++)options.add("选项"+i);q.set("options",options);q.put("answer",count-1);WorkspaceValidator.validate(data);
            q.put("answer",count);assertThrows(ApiException.class,()->WorkspaceValidator.validate(data));
        }
        for(int count:List.of(1,27)){
            var data=Fixtures.workspace();ArrayNode options=Json.array();for(int i=0;i<count;i++)options.add("选项"+i);((ObjectNode)data.path("banks").get(0).path("questions").get(0)).set("options",options);
            assertThrows(ApiException.class,()->WorkspaceValidator.validate(data));
        }
        var duplicate=Fixtures.workspace();((ObjectNode)duplicate.path("banks").get(0).path("questions").get(0)).set("options",Json.array().add("重复").add(" 重复 "));
        assertThrows(ApiException.class,()->WorkspaceValidator.validate(duplicate));
    }

}
