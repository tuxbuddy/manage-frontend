ARG RUNTIME_IMAGE=docker.io/opencloudos/opencloudos9-minimal:9.6-v20260714
FROM ${RUNTIME_IMAGE}
ENV ENTRY=/home
ENV DEST=/usr/share/nginx/html
ENV CONF=/etc/nginx
RUN groupadd -g 1001 旧系统 \
    && useradd -u 1001 -g 1001 旧系统 \
    && mkdir -p /data/旧系统-frontend \
    && chown -R 旧系统:旧系统 /data/旧系统-frontend \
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
