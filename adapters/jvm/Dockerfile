# Builds the runner for the two Kotlin tools. All downloaded code is built in here, never on the host.
FROM gradle:9.8.2-jdk21@sha256:85f8f572045bfb31874d66d7d8a2bd0c17d8cb9ad34b6a4d02f5d552b4b92c04 AS sources
COPY fetch.sh /fetch.sh
# Address, revision, SHA-256 of the files, and the files that we need.
RUN sh /fetch.sh /pennywise https://github.com/sarim2000/pennywiseai-tracker.git 158fa6ffb0894e8175aee6a653a579296ebc6c93 519cf2e08d976d1f54c14dc2257f201b3d31f7b96293527ef2746bab6ecfd6b0 \
      /LICENSE /parser-core/ /shared/src/bankParserMain/kotlin/com/pennywiseai/shared/domain/usecase/BankParserBridge.kt
RUN sh /fetch.sh /txnparse https://github.com/akshar2324/txnparse.git 0f23d6663f48b3411fc65689a455424279fe78aa 9994375e05b1372917dd88bbf45543733495b9507aa3b712bc7783170f748ca7 \
      /LICENSE /build.gradle.kts /settings.gradle.kts /src/main/

# PIN is only for pin.sh, which records the hashes of all packages.

# PennyWise's parser-core, with the build files that its author made for containers.
FROM sources AS parser-core
ARG PIN=""
WORKDIR /pennywise/parser-core
RUN cp build.docker.gradle.kts build.gradle.kts && cp settings.docker.gradle.kts settings.gradle.kts
COPY verification/parser-core.xml gradle/verification-metadata.xml
RUN gradle jar $PIN --no-daemon --console=plain

FROM sources AS txnparse
ARG PIN=""
WORKDIR /txnparse
COPY verification/txnparse.xml gradle/verification-metadata.xml
RUN gradle jar $PIN --no-daemon --console=plain

FROM sources AS runner
ARG PIN=""
WORKDIR /runner
COPY build.gradle.kts settings.gradle.kts ./
COPY src src
COPY verification/runner.xml gradle/verification-metadata.xml
COPY --from=parser-core /pennywise/parser-core/build/libs/ libs/
COPY --from=txnparse /txnparse/build/libs/ libs/
# How PennyWise's author guesses the bank if there is no sender. It isn't in parser-core, so the functions are
# taken from the app's source as they are.
RUN sh /fetch.sh --guess /pennywise/shared/src/bankParserMain/kotlin/com/pennywiseai/shared/domain/usecase/BankParserBridge.kt \
      src/main/kotlin/PennyWiseGuess.kt
RUN gradle installDist $PIN --no-daemon --console=plain

FROM scratch AS pins
COPY --from=parser-core /pennywise/parser-core/gradle/verification-metadata.xml /parser-core.xml
COPY --from=txnparse /txnparse/gradle/verification-metadata.xml /txnparse.xml
COPY --from=runner /runner/gradle/verification-metadata.xml /runner.xml

FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
LABEL verbatim-sms=""
COPY --from=runner /runner/build/install/runner/lib/ /app/
COPY --from=sources /pennywise/LICENSE /licences/PennyWise
COPY --from=sources /txnparse/LICENSE /licences/txnparse
COPY LICENSE /licences/runner
USER 65532:65532
ENTRYPOINT ["java", "-XX:-UsePerfData", "-XX:+UseSerialGC", "-Xmx64m", "-cp", "/app/*", "verbatimsms.RunnerKt"]
