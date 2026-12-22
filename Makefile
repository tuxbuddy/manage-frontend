# Manager 前端：依赖安装与生产构建
# 与 CI 保持一致，优先使用 nvm 中的 Node.js 22。
.PHONY: all deps build lint e2e check-node clean

NVM_DIR ?= $(HOME)/.nvm
# 例如 .../versions/node/v22.24.0
NVM22_HOME := $(shell ls -d "$(NVM_DIR)"/versions/node/v22.* 2>/dev/null | sort -V | tail -1)
ifneq ($(NVM22_HOME),)
export PATH := $(NVM22_HOME)/bin:$(PATH)
endif

NPM ?= npm

all: build

check-node:
	@node -e 'const [m,n,p]=process.versions.node.split(".").map(Number);const min={22:2305,24:2203,26:1301};if(m<27 && (!(m in min) || n*100+p<min[m])){console.error("Use Node 22.24+ or another supported version from package.json");process.exit(1)}'

deps: check-node
	$(NPM) ci

node_modules: package.json package-lock.json
	$(NPM) ci

build: check-node node_modules
	$(NPM) run build

lint: check-node node_modules
	$(NPM) run lint

# 浏览器 E2E：Playwright 会拉起 manage-service（SQLite）与 Vite dev server。
e2e: check-node node_modules
	$(NPM) run test:e2e

clean:
	rm -rf dist node_modules
