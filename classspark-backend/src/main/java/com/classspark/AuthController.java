package com.classspark;

import jakarta.servlet.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import java.security.Principal;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api")
public class AuthController {
    private final AuthService auth;
    @Value("${classspark.secure-cookie}") boolean secure;
    @Value("${classspark.session-hours}") int sessionHours;
    private final ConcurrentHashMap<String,long[]> attempts=new ConcurrentHashMap<>();
    public AuthController(AuthService auth) { this.auth=auth; }
    @GetMapping("/health") Map<String,String> health(){ return Map.of("status","ok"); }
    @GetMapping("/auth/csrf") Map<String,String> csrf(CsrfToken token){ return Map.of("token",token.getToken()); }
    @PostMapping("/auth/register") Object register(@RequestBody Map<String,String> body,HttpServletRequest request,HttpServletResponse response) {
        rateLimit(request);String id=auth.register(body.get("email"),body.get("password"),body.get("name"));cookie(response,auth.session(id),Math.clamp(sessionHours,1,720)*3600L); new org.springframework.security.web.csrf.CookieCsrfTokenRepository().saveToken(null,request,response);return auth.profile(id);
    }
    @PostMapping("/auth/login") Object login(@RequestBody Map<String,String> body,HttpServletRequest request,HttpServletResponse response) {
        rateLimit(request);String id=auth.login(body.get("email"),body.get("password"));cookie(response,auth.session(id),Math.clamp(sessionHours,1,720)*3600L); new org.springframework.security.web.csrf.CookieCsrfTokenRepository().saveToken(null,request,response);return auth.profile(id);
    }
    @GetMapping("/me") Object me(Principal principal){return auth.profile(principal.getName());}
    @PostMapping("/auth/logout") void logout(@CookieValue(name=SecurityConfig.COOKIE,required=false) String token,HttpServletRequest request,HttpServletResponse response){auth.logout(token);cookie(response,"",0);new org.springframework.security.web.csrf.CookieCsrfTokenRepository().saveToken(null,request,response); }
    private void cookie(HttpServletResponse response,String token,long seconds){response.addHeader("Set-Cookie",ResponseCookie.from(SecurityConfig.COOKIE,token).httpOnly(true).secure(secure).sameSite("Lax").path("/api").maxAge(seconds).build().toString());}
    private void rateLimit(HttpServletRequest request){
        long now=System.currentTimeMillis();
        if(attempts.size()>10000) attempts.entrySet().removeIf(e->e.getValue()[0]<now);
        if(attempts.size()>10000)throw new ApiException(429,"请求过多，请稍后重试");
        long[] window=attempts.compute(request.getRemoteAddr(),(k,v)->v==null||v[0]<now?new long[]{now+900000,1}:new long[]{v[0],v[1]+1});
        if(window[1]>30)throw new ApiException(429,"登录或注册过于频繁，请 15 分钟后再试");
    }
}
