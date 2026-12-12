package com.classspark;

import tools.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.multipart.MultipartFile;
import org.apache.pdfbox.Loader;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.XMLConstants;
import java.nio.file.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;

@Service
public class CoursewareService {
    final WorkspaceService workspace;final Path root;
    public CoursewareService(WorkspaceService workspace,@Value("${classspark.storage-root}") String root)throws IOException{this.workspace=workspace;this.root=Path.of(root).toAbsolutePath().normalize();Files.createDirectories(this.root);}
    public List<ObjectNode> list(String owner){return workspace.rows("SELECT payload FROM cs_courseware WHERE teacher_id=? ORDER BY updated_at DESC,id",owner);}
    public ObjectNode get(String owner,String id){return workspace.rows("SELECT payload FROM cs_courseware WHERE teacher_id=? AND id=?",owner,id).stream().findFirst().orElseThrow(ApiException::missing);}
    @Transactional public ObjectNode save(String owner,String id,ObjectNode doc,MultipartFile file)throws IOException{
        workspace.lock(owner);if(!id.equals(Json.id(doc,"id")))throw ApiException.bad("课件标识不一致");String revision=Json.id(doc,"revision");Json.required(doc,"name",100);WorkspaceValidator.limited(doc,"description",300);WorkspaceValidator.limited(doc,"grade",30);WorkspaceValidator.limited(doc,"unit",80);
        if(workspace.database().queryForObject("SELECT COUNT(*) FROM cs_subject WHERE teacher_id=? AND id=?",Long.class,owner,Json.id(doc,"subjectId"))==0)throw ApiException.bad("课件科目不存在");
        String bank=Json.text(doc,"bankId");if(!bank.isEmpty()&&workspace.database().queryForObject("SELECT COUNT(*) FROM cs_bank WHERE teacher_id=? AND id=? AND subject_id=?",Long.class,owner,bank,Json.text(doc,"subjectId"))==0)throw ApiException.bad("关联题库不存在或科目不符");
        var previous=workspace.rows("SELECT payload FROM cs_courseware WHERE teacher_id=? AND id=?",owner,id);ObjectNode old=previous.isEmpty()?null:previous.getFirst();
        if(old!=null&&doc.path("serverVersion").asLong(-1)!=old.path("serverVersion").asLong())throw ApiException.conflict("课件已被其他页面修改，请刷新后重试");
        long now=workspace.now();doc.put("ownerId",owner).put("createdAt",old==null?now:old.path("createdAt").asLong()).put("updatedAt",now).put("serverVersion",old==null?1:old.path("serverVersion").asLong()+1);doc.remove("demoKey");
        Path written=null;String key=null,kind=null,original=null;long size=0;int pageCount=0;
        if(file!=null&&!file.isEmpty()){
            if(file.getSize()>100L*1024*1024)throw ApiException.bad("课件不能超过 100 MB");if(old!=null&&revision.equals(Json.text(old,"revision")))throw ApiException.bad("替换文件必须使用新版本标识");
            original=Optional.ofNullable(file.getOriginalFilename()).orElse("courseware").replaceAll("[\\r\\n\\u0000]","");if(original.length()>254)throw ApiException.bad("文件名过长");
            kind=original.toLowerCase(Locale.ROOT).endsWith(".pptx")?"pptx":original.toLowerCase(Locale.ROOT).endsWith(".pdf")?"pdf":"";if(kind.isEmpty())throw ApiException.bad("仅支持 PPTX / PDF");
            Files.createDirectories(root.resolve(owner));Path temp=Files.createTempFile(root.resolve(owner),"upload-",".tmp");
            try{file.transferTo(temp);size=Files.size(temp);if(size==0||size>100L*1024*1024)throw ApiException.bad("文件大小不正确");pageCount=inspect(temp,kind);key=owner+"/"+Json.uuid()+"."+kind;written=root.resolve(key);try{Files.move(temp,written,StandardCopyOption.ATOMIC_MOVE);}catch(AtomicMoveNotSupportedException e){Files.move(temp,written);}Path finalWritten=written;TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){@Override public void afterCompletion(int status){if(status!=STATUS_COMMITTED)deleteFile(finalWritten);}});}finally{Files.deleteIfExists(temp);}
            doc.put("kind",kind).put("fileName",original).put("size",size).put("pageCount",pageCount);
        }else{if(old==null||!revision.equals(Json.text(old,"revision")))throw ApiException.bad("创建或替换课件需要上传原文件");for(String field:List.of("kind","fileName","size","pageCount"))doc.set(field,old.path(field));}
        Long trashed=doc.path("trashedAt").isNumber()?doc.path("trashedAt").asLong():null;
        workspace.database().update("INSERT INTO cs_courseware(teacher_id,id,revision,updated_at,trashed_at,payload) VALUES(?,?,?,?,?,CAST(? AS jsonb)) ON CONFLICT(teacher_id,id) DO UPDATE SET revision=EXCLUDED.revision,updated_at=EXCLUDED.updated_at,trashed_at=EXCLUDED.trashed_at,payload=EXCLUDED.payload",owner,id,revision,now,trashed,Json.write(doc));
        if(written!=null)workspace.database().update("INSERT INTO cs_courseware_file(teacher_id,courseware_id,revision,storage_key,original_name,size_bytes,kind,page_count) VALUES(?,?,?,?,?,?,?,?)",owner,id,revision,key,original,size,kind,pageCount);return doc;
    }
    public Path file(String owner,String id,String revision){get(owner,id);var paths=workspace.database().query("SELECT storage_key FROM cs_courseware_file WHERE teacher_id=? AND courseware_id=? AND revision=?",(r,n)->r.getString(1),owner,id,revision);if(paths.isEmpty())throw ApiException.missing();Path path=root.resolve(paths.getFirst()).normalize();if(!path.startsWith(root)||!Files.isRegularFile(path))throw ApiException.missing();return path;}
    @Transactional public void purge(String owner,String id){workspace.lock(owner);ObjectNode doc=get(owner,id);if(!doc.has("trashedAt")||doc.path("trashedAt").isNull())throw ApiException.bad("请先移入回收站再永久删除");var paths=workspace.database().query("SELECT storage_key FROM cs_courseware_file WHERE teacher_id=? AND courseware_id=?",(r,n)->root.resolve(r.getString(1)).normalize(),owner,id);workspace.database().update("DELETE FROM cs_courseware WHERE teacher_id=? AND id=?",owner,id);TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization(){@Override public void afterCommit(){paths.stream().filter(p->p.startsWith(root)).forEach(CoursewareService::deleteFile);}});}
    public ObjectNode progress(String owner,String id,String revision,String classId){get(owner,id);return workspace.database().query("SELECT page,updated_at FROM cs_courseware_progress WHERE teacher_id=? AND courseware_id=? AND revision=? AND class_id=?",(r,n)->Json.object().put("ownerId",owner).put("coursewareId",id).put("revision",revision).put("classId",classId).put("page",r.getInt(1)).put("updatedAt",r.getLong(2)),owner,id,revision,classId).stream().findFirst().orElse(null);}
    @Transactional public void progress(String owner,String id,ObjectNode value){workspace.lock(owner);ObjectNode doc=get(owner,id);String revision=Json.id(value,"revision"),classId=Json.id(value,"classId");int page=Json.integer(value,"page",0,doc.path("pageCount").asInt()-1);if(!revision.equals(Json.text(doc,"revision"))||doc.path("trashedAt").isNumber())throw ApiException.conflict("课件版本已更新或已被移入回收站");if(workspace.database().queryForObject("SELECT COUNT(*) FROM cs_class WHERE teacher_id=? AND id=?",Long.class,owner,classId)==0)throw ApiException.bad("班级不存在");workspace.database().update("INSERT INTO cs_courseware_progress(teacher_id,courseware_id,revision,class_id,page,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(teacher_id,courseware_id,revision,class_id) DO UPDATE SET page=EXCLUDED.page,updated_at=EXCLUDED.updated_at",owner,id,revision,classId,page,workspace.now());}
    static int inspect(Path file,String kind)throws IOException{
        int pages;
        try{
            if(kind.equals("pdf")){try(var pdf=Loader.loadPDF(file.toFile())){if(pdf.isEncrypted())throw ApiException.bad("不支持加密 PDF");pages=pdf.getNumberOfPages();}}
            else{
                long expanded=0;int entries=0;byte[] presentation=null;boolean types=false;byte[] buffer=new byte[8192];
                try(var zip=new ZipInputStream(Files.newInputStream(file))){ZipEntry entry;while((entry=zip.getNextEntry())!=null){if(++entries>20000)throw ApiException.bad("PPTX 内容过多");boolean isPresentation=entry.getName().equals("ppt/presentation.xml");if(entry.getName().equals("[Content_Types].xml"))types=true;ByteArrayOutputStream xml=isPresentation?new ByteArrayOutputStream():null;int n;while((n=zip.read(buffer))!=-1){expanded+=n;if(expanded>256L*1024*1024)throw ApiException.bad("PPTX 解压后超过 256 MB");if(xml!=null){if(xml.size()+n>2*1024*1024)throw ApiException.bad("PPTX 结构过大");xml.write(buffer,0,n);}}if(xml!=null)presentation=xml.toByteArray();}}
                if(presentation==null||!types)throw ApiException.bad("PPTX 格式不正确");var factory=DocumentBuilderFactory.newInstance();factory.setNamespaceAware(true);factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true);factory.setFeature("http://xml.org/sax/features/external-general-entities",false);factory.setFeature("http://xml.org/sax/features/external-parameter-entities",false);factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD,"");factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA,"");var xml=factory.newDocumentBuilder().parse(new ByteArrayInputStream(presentation));pages=xml.getElementsByTagNameNS("http://schemas.openxmlformats.org/presentationml/2006/main","sldId").getLength();
            }
        }catch(ApiException e){throw e;}catch(Exception e){throw ApiException.bad("文件损坏、格式不正确或已加密");}
        if(pages<1||pages>200)throw ApiException.bad("课件需包含 1–200 页");return pages;
    }
    private static void deleteFile(Path path){try{Files.deleteIfExists(path);}catch(IOException error){org.slf4j.LoggerFactory.getLogger(CoursewareService.class).error("Orphaned courseware file requires cleanup: {}",path);}}
}
