/**
 * 系统代理探测（index.js / update.js 共用）
 *
 * 为什么需要：axios 默认只认 HTTP_PROXY / HTTPS_PROXY 环境变量，
 * 不读 Windows 的「系统代理」（注册表 Internet Settings）。
 * 本地直连 api.bgm.tv 不通，所以这里主动探测一次。
 */
const { execFileSync } = require('child_process');

let cachedProxy = undefined;

// 返回代理地址字符串，如 "http://127.0.0.1:65533"；探测不到返回 null
function detectProxyUrl() {
    const envProxy = process.env.HTTPS_PROXY || process.env.https_proxy
        || process.env.HTTP_PROXY || process.env.http_proxy
        || process.env.ALL_PROXY || process.env.all_proxy;
    if (envProxy) return envProxy;

    if (process.platform !== 'win32') return null;

    try {
        const output = execFileSync('reg', [
            'query',
            'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
        ], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });

        if (!/ProxyEnable\s+REG_DWORD\s+0x1/i.test(output)) return null;

        const server = output.match(/ProxyServer\s+REG_SZ\s+(.+)/i);
        if (!server) return null;

        // ProxyServer 可能是 "http=127.0.0.1:7890;https=..." 这种格式
        const parts = server[1].trim().split(';');
        const picked = parts.find(p => /^https=/i.test(p)) || parts[0];
        return picked.replace(/^[a-z]+=/i, '').trim();
    } catch {
        return null;
    }
}

// 给 axios 用的配置：{ url, config }
// 没探测到代理时 config = false（让 axios 直连）
function proxyConfig() {
    if (cachedProxy === undefined) cachedProxy = detectProxyUrl();
    if (!cachedProxy) return { url: null, config: false };

    try {
        const u = new URL(/^[a-z]+:\/\//i.test(cachedProxy) ? cachedProxy : `http://${cachedProxy}`);
        return {
            url: `${u.protocol}//${u.host}`,
            config: {
                protocol: u.protocol.replace(':', ''),
                host: u.hostname,
                port: Number(u.port) || 80,
            },
        };
    } catch {
        return { url: null, config: false };
    }
}

module.exports = { detectProxyUrl, proxyConfig };
