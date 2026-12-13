# syntax=docker/dockerfile:1.7
# Keep the builder image configurable so compose can use the local/registry
# mirror. The default avoids Docker Hub in environments where it is slow or
# blocked, while BACKEND_BUILD_IMAGE can still override it explicitly.
# Java 25 LTS builds the jar (still at language level 21, see pom.xml) and runs it. Temurin 25.0.5 negotiates the post-quantum
# hybrid TLS key exchange (X25519MLKEM768) for the calls the backend makes to other servers; Java 21 did not. Keep the tag on the
# latest 25 update: the probe eqms.pqc.jvm.hybrid.tls.supported must stay 1.
ARG MAVEN_IMAGE=mirror.gcr.io/library/maven:3.9.16-eclipse-temurin-25
ARG JRE_IMAGE=eclipse-temurin:25-jre-jammy
FROM ${MAVEN_IMAGE} AS build

WORKDIR /workspace

COPY pom.xml .
RUN mvn -q -DskipTests dependency:go-offline

COPY src ./src
RUN mvn -q -DskipTests clean package

FROM ${JRE_IMAGE}

ENV TZ=Asia/Ho_Chi_Minh

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
        curl \
        ffmpeg \
        fontconfig \
        fonts-dejavu-core \
        fonts-liberation \
        tzdata \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN groupadd --system eqms \
    && useradd --system --gid eqms --home-dir /app --shell /usr/sbin/nologin eqms \
    && mkdir -p /app/storage/revisions /app/logs /app/data/integrity-seal \
    && chown -R eqms:eqms /app

COPY --from=build --chown=eqms:eqms /workspace/target/eqms-backend-*.jar /app/eqms-backend.jar

USER eqms

EXPOSE 5000

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-Djava.io.tmpdir=/tmp", "-jar", "/app/eqms-backend.jar"]
