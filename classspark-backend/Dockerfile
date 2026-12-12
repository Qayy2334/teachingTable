FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml maven-settings.xml ./
COPY src ./src
RUN mvn -s maven-settings.xml -B -DskipTests package

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S -G app app && mkdir -p /data/courseware && chown -R app:app /data
WORKDIR /app
COPY --from=build /app/target/classspark-backend-1.0.0.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java","-XX:MaxRAMPercentage=70","-jar","/app/app.jar"]
