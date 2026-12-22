# 可通过 --build-arg NODE_IMAGE=... 切换为内网镜像。
ARG NODE_IMAGE=docker.io/library/node:22.24-alpine
FROM ${NODE_IMAGE}

# 设置工作目录
WORKDIR /space

# 将 by 中的文件列表 COPY 过来
COPY . .

# 根据 COPY 过来的文件进行依赖的安装
RUN npm ci

# 设置好需要的环境变量
ENV NODE_PATH=/space/node_modules

