package com.classspark;

import tools.jackson.databind.node.ObjectNode;

class Fixtures {
    static ObjectNode workspace(){return Json.parse("""
        {"version":1,"profile":{"name":"测试老师","school":""},
        "classes":[{"id":"c1","name":"一班","description":"","color":"purple"},{"id":"c2","name":"二班","description":"","color":"green"}],
        "subjects":[{"id":"chinese","name":"语文","icon":"","color":"purple"}],
        "students":[{"id":"s1","classId":"c1","number":"001","name":"学生甲","avatar":0},{"id":"s2","classId":"c1","number":"002","name":"学生乙","avatar":1}],
        "banks":[{"id":"b1","subjectId":"chinese","name":"测试题库","description":"","icon":"","updatedAt":1,"questions":[{"id":"q1","text":"正确选项是？","options":["正确","错误一","错误二","错误三"],"answer":0,"explanation":""},{"id":"q2","text":"正确答案是？","options":["正确","甲","乙","丙"],"answer":0,"explanation":""}]}],"quotas":{},"seats":{},"matches":[]}
        """);}
    static ObjectNode start(){return Json.parse("""
        {"requestId":"match1","classId":"c1","subjectId":"chinese","bankId":"b1","studentIds":["s1","s2"],"count":2,"duration":10000,"quota":{"mode":"unlimited","limit":5}}
        """);}
}
