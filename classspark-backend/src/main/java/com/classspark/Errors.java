package com.classspark;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.http.converter.HttpMessageNotReadableException;
import java.util.Map;

@RestControllerAdvice
public class Errors {
    @ExceptionHandler(ApiException.class)
    ResponseEntity<?> known(ApiException error) { return ResponseEntity.status(error.status).body(Map.of("message", error.getMessage())); }
    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<?> duplicate() { return ResponseEntity.status(409).body(Map.of("message", "数据重复或关联不正确，请刷新后重试")); }
    @ExceptionHandler({HttpMessageNotReadableException.class, IllegalArgumentException.class})
    ResponseEntity<?> invalid() { return ResponseEntity.badRequest().body(Map.of("message", "请求格式不正确")); }
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<?> tooLarge() { return ResponseEntity.status(413).body(Map.of("message", "上传文件不能超过 100 MB")); }
    @ExceptionHandler(Exception.class)
    ResponseEntity<?> unknown(Exception error) {
        org.slf4j.LoggerFactory.getLogger(Errors.class).error("Request failed", error);
        return ResponseEntity.internalServerError().body(Map.of("message", "服务暂时不可用，请稍后重试"));
    }
}
