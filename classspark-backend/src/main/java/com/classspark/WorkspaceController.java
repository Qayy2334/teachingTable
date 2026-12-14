package com.classspark;

import tools.jackson.databind.node.ObjectNode;
import org.springframework.web.bind.annotation.*;
import java.security.Principal;

@RestController
@RequestMapping("/api")
public class WorkspaceController {
    final WorkspaceService workspace;final MatchService matches;final DeletionService deletion;
    public WorkspaceController(WorkspaceService workspace,MatchService matches,DeletionService deletion){this.workspace=workspace;this.matches=matches;this.deletion=deletion;}
    @GetMapping("/workspace") Object get(Principal p){return workspace.get(p.getName());}
    @PutMapping("/workspace") Object save(Principal p,@RequestBody ObjectNode body){if(!body.path("workspace").isObject()||!body.path("revision").isIntegralNumber())throw ApiException.bad("工作区请求格式不正确");return workspace.save(p.getName(),body.path("revision").asLong(),(ObjectNode)body.path("workspace"));}
    @PostMapping("/workspace/reset") Object reset(Principal p,@RequestBody ObjectNode body){return workspace.reset(p.getName(),body.path("revision").asLong(-1));}
    @PostMapping("/subjects/{id}/delete") Object deleteSubject(Principal p,@PathVariable String id,@RequestBody ObjectNode body){return workspace.deleteSubject(p.getName(),id,body.path("revision").asLong(-1));}
    @PostMapping("/students/delete") Object deleteStudents(Principal p,@RequestBody ObjectNode body){return deletion.students(p.getName(),body);}
    @PostMapping("/classes/{id}/delete") Object deleteClass(Principal p,@PathVariable String id,@RequestBody ObjectNode body){return deletion.schoolClass(p.getName(),id,body.path("revision").asLong(-1));}
    @PostMapping("/banks/{id}/delete") Object deleteBank(Principal p,@PathVariable String id,@RequestBody ObjectNode body){return deletion.bank(p.getName(),id,body.path("revision").asLong(-1));}
    @PostMapping("/banks/{id}/questions/delete") Object deleteQuestions(Principal p,@PathVariable String id,@RequestBody ObjectNode body){return deletion.questions(p.getName(),id,body);}
    @PostMapping("/matches") Object start(Principal p,@RequestBody ObjectNode body){return matches.start(p.getName(),body);}
    @PostMapping("/matches/{id}/answers") Object answer(Principal p,@PathVariable String id,@RequestBody ObjectNode body){return matches.answer(p.getName(),id,body);}
    @PostMapping("/matches/{id}/finish") Object finish(Principal p,@PathVariable String id){return matches.finish(p.getName(),id);}
    @PostMapping("/matches/{id}/cancel") Object cancel(Principal p,@PathVariable String id){return matches.cancel(p.getName(),id);}
    @PostMapping("/matches/{id}/revoke") Object revoke(Principal p,@PathVariable String id,@RequestBody ObjectNode body){return matches.revoke(p.getName(),id,body);}
    @GetMapping("/leaderboard/total")
    Object totalStandings(Principal p, @RequestParam String classId, @RequestParam(required=false) String week) {
        return standings(p, classId, null, week);
    }
    @GetMapping("/leaderboard") Object standings(Principal p,@RequestParam String classId,@RequestParam String subjectId,@RequestParam(required=false) String week){ObjectNode envelope=workspace.get(p.getName());return MatchEngine.standings((ObjectNode)envelope.path("workspace"),classId,subjectId,week==null?MatchEngine.week(workspace.now()):week);}
}
