# Manager 前端：依赖安装与生产构建
# 需要 Node.js >= 20（当前前端依赖基线）
#
# make 子进程通常不会 source ~/.bashrc，故可能仍用系统自带的旧 node。
# 若已通过 nvm 安装 Node 20+，下面会把「最新已安装的 v20.x」的 bin 置于 PATH 最前。

.PHONY: all deps build lint e2e check-node clean

NVM_DIR ?= $(HOME)/.nvm
# 例如 .../versions/node/v20.19.0
NVM20_HOME := $(shell ls -d "$(NVM_DIR)"/versions/node/v20.* 2>/dev/null | sort -V | tail -1)
ifneq ($(NVM20_HOME),)
export PATH := $(NVM20_HOME)/bin:$(PATH)
endif

NPM ?= npm

all: build

check-node:
	@node -e 'const m=+process.versions.node.split(".")[0]; if(m<20){console.error("Node.js 20+ required, got "+process.version+"; install nvm Node 20 or set PATH to node>=20"); process.exit(1)}'

deps: check-node
	$(NPM) install

node_modules: package.json
	$(NPM) install

build: check-node node_modules
	$(NPM) run build

lint: check-node node_modules
	$(NPM) run lint

# 浏览器 E2E：Playwright 会拉起 manage-service（SQLite）与 Vite dev server。
e2e: check-node node_modules
	$(NPM) run test:e2e

clean:
	rm -rf dist node_modules
