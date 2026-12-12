package com.classspark;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.springframework.boot.SpringApplication;
import java.nio.file.Path;

/** Isolated local QA helper; never included in the production JAR. */
public class LocalSmokeServer {
    public static void main(String[] args)throws Exception{
        var postgres=EmbeddedPostgres.builder().start();
        var context=SpringApplication.run(Application.class,
            "--server.address=127.0.0.1","--server.port=18080",
            "--spring.datasource.url="+postgres.getJdbcUrl("postgres","postgres"),
            "--spring.datasource.username=postgres","--spring.datasource.password=",
            "--classspark.allow-registration=true","--classspark.secure-cookie=false",
            "--classspark.storage-root="+Path.of("../../work/server-smoke-courseware").toAbsolutePath());
        Runtime.getRuntime().addShutdownHook(new Thread(()->{context.close();try{postgres.close();}catch(Exception ignored){}}));
    }
}
