#!/bin/bash

#backendaddr=${backendaddr}
#echo $backendaddr
#
#if [ "${BackendAddr}x" == "x" ]; then
#    echo "backendaddr should be set, exit now"
#    exit -1
#fi

NGINX_CONF_DIR="/etc/nginx"
NGINX_CONF_TPL="nginx.conf.tpl"
NGINX_CONF_FILE="nginx.conf"

cp ${NGINX_CONF_DIR}/${NGINX_CONF_TPL} ${NGINX_CONF_DIR}/${NGINX_CONF_FILE}
#sed -i "s#BACKEND_ADDR#${BackendAddr}#g" ${NGINX_CONF_DIR}/${NGINX_CONF_FILE}

nginx -g 'daemon off;'
