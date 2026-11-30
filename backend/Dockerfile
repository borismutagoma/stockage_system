# Stage 1: Build Spring Boot JAR with Maven Wrapper
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app

COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B

COPY src src
RUN ./mvnw package -DskipTests -B

# Stage 2: Lightweight Runtime Image
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

RUN mkdir -p /app/data /app/storage
COPY --from=build /app/target/*.jar app.jar

EXPOSE 8080
ENV APP_STORAGE_ROOT=/app/storage
ENTRYPOINT ["java", "-Djava.awt.headless=true", "-jar", "app.jar"]
