package com.classspark;

import tools.jackson.databind.node.ObjectNode;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.*;
import org.springframework.core.io.*;
import org.springframework.web.multipart.MultipartFile;
import java.security.Principal;
import java.nio.charset.StandardCharsets;

@RestController
@RequestMapping("/api/courseware")
public class CoursewareController {
    final CoursewareService service;
    public CoursewareController(CoursewareService service){this.service=service;}
    @GetMapping Object list(Principal p){return service.list(p.getName());}
    @GetMapping("/{id}") Object get(Principal p,@PathVariable String id){return service.get(p.getName(),id);}
    @PutMapping(value="/{id}",consumes=MediaType.MULTIPART_FORM_DATA_VALUE) Object save(Principal p,@PathVariable String id,@RequestPart("document") String document,@RequestPart(value="file",required=false) MultipartFile file)throws Exception{return service.save(p.getName(),id,Json.parse(document),file);}
    @GetMapping("/{id}/file") ResponseEntity<Resource> file(Principal p,@PathVariable String id,@RequestParam String revision)throws Exception{var doc=service.get(p.getName(),id);var path=service.file(p.getName(),id,revision);return ResponseEntity.ok().contentType(MediaType.APPLICATION_OCTET_STREAM).contentLength(java.nio.file.Files.size(path)).cacheControl(CacheControl.noStore()).header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename(Json.text(doc,"fileName"),StandardCharsets.UTF_8).build().toString()).body(new FileSystemResource(path));}
    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT) void purge(Principal p,@PathVariable String id){service.purge(p.getName(),id);}
    @GetMapping("/{id}/progress") Object progress(Principal p,@PathVariable String id,@RequestParam String revision,@RequestParam String classId){return service.progress(p.getName(),id,revision,classId);}
    @PutMapping("/{id}/progress") @ResponseStatus(HttpStatus.NO_CONTENT) void progress(Principal p,@PathVariable String id,@RequestBody ObjectNode body){service.progress(p.getName(),id,body);}
}
