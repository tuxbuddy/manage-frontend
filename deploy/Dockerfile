ARG RUNTIME_IMAGE=docker.io/opencloudos/opencloudos9-minimal:9.6-v20260714
FROM ${RUNTIME_IMAGE}
ENV ENTRY=/home
ENV DEST=/usr/share/nginx/html
ENV CONF=/etc/nginx
RUN groupadd -g 1001 ocmanager \
    && useradd -u 1001 -g 1001 ocmanager \
    && mkdir -p /data/ocmanager-frontend \
    && chown -R ocmanager:ocmanager /data/ocmanager-frontend \
    && dnf install -y nginx vi telnet net-tools \
    && dnf clean all \
    && chown -R nginx:nginx /var/lib/nginx

#修改成Asia/Shanghai的时区
RUN /bin/rm -rf /etc/localtime && ln -s /usr/share/zoneinfo/Asia/Shanghai /etc/localtime

COPY dist ${DEST}/
COPY deploy/entrypoint.sh ${ENTRY}/
COPY deploy/nginx.conf.tpl ${CONF}/

RUN chmod +x ${ENTRY}/entrypoint.sh

ENTRYPOINT ["/home/entrypoint.sh"]
