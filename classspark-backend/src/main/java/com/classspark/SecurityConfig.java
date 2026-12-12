package com.classspark;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.*;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.csrf.*;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;
import java.time.Clock;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.util.*;

@Configuration
public class SecurityConfig {
    static final String COOKIE = "CLASS_SPARK_SESSION";
    static String hash(String token) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }
    @Bean SecurityFilterChain chain(HttpSecurity http, JdbcTemplate jdbc, Clock clock) throws Exception {
        return http
            .sessionManagement(s -> s.disable())
            .securityContext(s -> s.securityContextRepository(new org.springframework.security.web.context.NullSecurityContextRepository()))
            .requestCache(cache -> cache.disable())
            .csrf(c -> c.csrfTokenRepository(new CookieCsrfTokenRepository()).csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()))
            .authorizeHttpRequests(a -> a.requestMatchers("/api/health", "/api/auth/csrf", "/api/auth/login", "/api/auth/register").permitAll().anyRequest().authenticated())
            .exceptionHandling(e -> e.authenticationEntryPoint((req,res,ex) -> jsonError(res,401,"请先登录"))
                .accessDeniedHandler((req,res,ex) -> jsonError(res,403,"请求校验失败，请刷新页面重试")))
            .addFilterBefore(new OncePerRequestFilter() {
                @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
                    String token = null;
                    if (request.getCookies()!=null) for (Cookie cookie:request.getCookies()) if (cookie.getName().equals(COOKIE)) token=cookie.getValue();
                    if (token!=null && token.matches("[a-zA-Z0-9_-]{43}")) {
                        List<String> ids = jdbc.query("SELECT teacher_id FROM cs_session WHERE token_hash=? AND expires_at>?",(rs,n)->rs.getString(1),hash(token),clock.millis());
                        if (!ids.isEmpty()) SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(ids.getFirst(),null,List.of()));
                    }
                    chain.doFilter(request,response);
                }
            }, UsernamePasswordAuthenticationFilter.class)
            .build();
    }
    static void jsonError(HttpServletResponse response,int status,String message) throws IOException {
        response.setStatus(status); response.setContentType("application/json;charset=UTF-8"); response.getWriter().write(Json.write(Json.object().put("message",message)));
    }
}
