ARG FIXTURE_BASE=alpine:3.20
FROM ${FIXTURE_BASE}
COPY server.sh /server.sh
RUN chmod 755 /server.sh
ENTRYPOINT ["/server.sh"]
