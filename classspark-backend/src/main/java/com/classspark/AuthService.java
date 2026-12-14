package com.classspark;

import tools.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import java.security.SecureRandom;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.*;

@Service
public class AuthService implements ApplicationRunner {
    private final JdbcTemplate db;
    private final Clock clock;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(12);
    @Value("${classspark.allow-registration}") boolean allowRegistration;
    @Value("${classspark.initial-email}") String initialEmail;
    @Value("${classspark.initial-password}") String initialPassword;
    @Value("${classspark.session-hours}") int sessionHours;
    public AuthService(JdbcTemplate db, Clock clock) { this.db=db; this.clock=clock; }
    @Override public void run(ApplicationArguments args) {
        if (db.queryForObject("SELECT COUNT(*) FROM cs_teacher",Long.class)==0 && !initialEmail.isBlank() && !initialPassword.isBlank()) {
            // TransactionTemplate is used because this startup callback is not a proxied self-call.
            new org.springframework.transaction.support.TransactionTemplate(new org.springframework.jdbc.support.JdbcTransactionManager(db.getDataSource())).execute(status -> { create(initialEmail,initialPassword,"老师"); return null; });
        }
    }
    @Transactional public String register(String email,String password,String name) {
        if (!allowRegistration) throw new ApiException(403,"服务器未开放注册，请联系管理员创建账号");
        return create(email,password,name);
    }
    private String create(String rawEmail,String password,String name) {
        String email = normalizeEmail(rawEmail);
        if (password==null || password.length()<8 || password.getBytes(StandardCharsets.UTF_8).length>72) throw ApiException.bad("密码需至少 8 位，且 UTF-8 编码不超过 72 字节");
        if (name==null || name.isBlank() || name.length()>30) throw ApiException.bad("教师称呼需为 1–30 字");
        String id=Json.uuid(); long now=clock.millis();
        db.update("INSERT INTO cs_teacher(id,email,password_hash,name,created_at) VALUES(?,?,?,?,?)",id,email,passwords.encode(password),name.trim(),now);
        db.update("INSERT INTO cs_workspace(teacher_id,updated_at) VALUES(?,?)",id,now);
        String[] ids={"chinese","english","math"},names={"语文","英语","数学"},icons={"📚","🔤","🧮"},colors={"purple","green","yellow"};
        for(int i=0;i<ids.length;i++) db.update("INSERT INTO cs_subject(teacher_id,id,payload) VALUES(?,?,CAST(? AS jsonb))",id,ids[i],Json.write(Json.object().put("id",ids[i]).put("name",names[i]).put("icon",icons[i]).put("color",colors[i]).put("sortOrder",i)));
        return id;
    }
    public String login(String rawEmail,String password) {
        String email = normalizeEmail(rawEmail);
        List<Map<String,Object>> users=db.queryForList("SELECT id,password_hash FROM cs_teacher WHERE email=?",email);
        String hash=users.isEmpty()?"$2a$12$6PYvdhx8Kwl4mW6ykeOrmuVHcY04faK8ZNL9DXS/UPPNkixvsuI.a":(String)users.getFirst().get("password_hash");
        if (password==null || password.length()>200 || !passwords.matches(password,hash) || users.isEmpty()) throw new ApiException(401,"邮箱或密码不正确");
        return (String)users.getFirst().get("id");
    }
    @Transactional public String session(String teacher) {
        db.update("DELETE FROM cs_session WHERE expires_at<?",clock.millis());
        byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);String token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        db.update("INSERT INTO cs_session(token_hash,teacher_id,expires_at) VALUES(?,?,?)",SecurityConfig.hash(token),teacher,clock.millis()+Math.clamp(sessionHours,1,720)*3600000L);
        return token;
    }
    public ObjectNode profile(String teacher) {
        return db.query("SELECT id,email,name,school FROM cs_teacher WHERE id=?",(r,n)->Json.object().put("id",r.getString(1)).put("email",r.getString(2)).put("name",r.getString(3)).put("school",r.getString(4)),teacher).stream().findFirst().orElseThrow(ApiException::missing);
    }
    public void logout(String token) { if(token!=null) db.update("DELETE FROM cs_session WHERE token_hash=?",SecurityConfig.hash(token)); }
    private String normalizeEmail(String email) {
        if(email==null || email.length()>254 || !email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) throw ApiException.bad("邮箱格式不正确");
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
