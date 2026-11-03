# Local qualification derivative only; no production installation is implied.
ARG BASE_IMAGE
FROM ${BASE_IMAGE}
ARG ORIGINAL_USER
ARG PROFILE
USER root
COPY patch.py /stage2-patch.py
RUN python /stage2-patch.py ${PROFILE}
USER ${ORIGINAL_USER}
LABEL io.positronic.stage2.qualification="mcp-cancellation-1.30.0"
