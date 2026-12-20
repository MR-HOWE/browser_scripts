// ==UserScript==
// @name         Website Light Inverter
// @namespace    local.howe
// @version      1.1.1
// @description  在指定网站自动识别深色背景并反色，支持强制反色和子域名例外
// @match        *://*/*
// @noframes
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @homepageURL  https://github.com/MR-HOWE/browser_scripts
// @updateURL    https://raw.githubusercontent.com/MR-HOWE/browser_scripts/main/website_light_inverter.user.js
// @downloadURL  https://raw.githubusercontent.com/MR-HOWE/browser_scripts/main/website_light_inverter.user.js
// ==/UserScript==

(function () {
    'use strict';

    const STORAGE_KEY = 'lightModeDomains';
    const STYLE_ID = 'userscript-light-inverter';

    /*
     * 初始网站列表。
     *
     * example.com 会同时匹配：
     *   example.com
     *   www.example.com
     *   abc.example.com
     *
     * 可以直接在这里填写，也可以之后通过油猴菜单修改。
     */
    const DEFAULT_DOMAINS = [
        // 'example.com',
        // 'github.com',
    ];

    const host = location.hostname.toLowerCase();
    const darkScheme = matchMedia('(prefers-color-scheme: dark)');
    const filter = 'invert(1) hue-rotate(180deg)';
    const css = `
        /* 保留网站的根背景。picture 内的 img 只需补偿一次。 */
        html, img, video, canvas, iframe {
            filter: ${filter} !important;
        }
    `;

    // 兼容旧列表。普通域名自动判断，+ 强制反色，! 排除。最具体的规则优先。
    function normalizeRule(input) {
        const prefix = input.match(/^[!+]/)?.[0] || '';
        const domain = input.slice(prefix.length).trim()
            .replace(/^https?:\/\//i, '').replace(/^\*\./, '');
        if (!domain || /^[!+]/.test(domain)) return '';
        try {
            const url = new URL('https://' + domain);
            return url.hostname && !url.username && !url.password
                ? prefix + url.hostname : '';
        } catch {
            return '';
        }
    }

    function getRules() {
        return GM_getValue(STORAGE_KEY, DEFAULT_DOMAINS)
            .map(normalizeRule).filter(Boolean);
    }

    function domainOf(rule) {
        return rule.replace(/^[!+]/, '');
    }

    function modeFor(rules) {
        let mode = 'off';
        let length = 0;
        for (const rule of rules) {
            const domain = domainOf(rule);
            if (domain.length < length) continue;
            if (host !== domain && !host.endsWith('.' + domain)) continue;
            length = domain.length;
            mode = rule.startsWith('!') ? 'off' : rule.startsWith('+') ? 'force' : 'auto';
        }
        return mode;
    }

    let mode = modeFor(getRules());
    let style;
    let frame;
    let context;

    function setInverted(enabled) {
        if (!enabled) {
            style?.remove();
            return;
        }
        if (style?.isConnected) return;
        if (!style) {
            style = document.createElement('style');
            style.id = STYLE_ID;
            style.textContent = css;
        }
        (document.head || document.documentElement).appendChild(style);
    }

    // 常规 RGB 直接解析，现代颜色空间（如 oklch）用 1px 画布转成 sRGB。
    function brightness(color) {
        const match = color.match(/^rgba?\(([^)]+)\)$/);
        let r, g, b, a;
        if (match) {
            [r, g, b, a = 1] = match[1].split(',').map(Number);
        } else {
            if (!context) {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 1;
                context = canvas.getContext('2d', { willReadFrequently: true });
            }
            if (!context) return null;
            context.clearRect(0, 0, 1, 1);
            context.fillStyle = color;
            context.fillRect(0, 0, 1, 1);
            [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
            a /= 255;
        }
        return a < 0.5 ? null : 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    // 从内容区向上找大面积背景，忽略小按钮、标签等局部配色。
    function backgroundAt(x, y) {
        let el = document.elementFromPoint(innerWidth * x, innerHeight * y);
        for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
            const rect = el.getBoundingClientRect();
            if (rect.width < innerWidth * 0.35 || rect.height < innerHeight * 0.25) continue;
            const value = brightness(getComputedStyle(el).backgroundColor);
            if (value !== null) return value;
        }
        return null;
    }

    function isDark() {
        const root = getComputedStyle(document.documentElement);
        const body = document.body && getComputedStyle(document.body);
        // 透明页面可能使用浏览器的默认画布色。
        const scheme = (body || root).colorScheme;
        const defaultDark = scheme.includes('dark') &&
            (!scheme.includes('light') || darkScheme.matches);
        const base = (body && brightness(body.backgroundColor)) ??
            brightness(root.backgroundColor) ?? (defaultDark ? 0 : 255);
        if (!body || !innerWidth || !innerHeight) return base < 128;
        const samples = [[0.25, 0.4], [0.5, 0.6], [0.75, 0.4]];
        return samples.filter(([x, y]) => (backgroundAt(x, y) ?? base) < 128).length >= 2;
    }

    function update() {
        frame = undefined;
        if (document.documentElement) {
            setInverted(mode === 'force' || (mode === 'auto' && isDark()));
        }
        updateMenus();
    }

    function schedule() {
        if (frame === undefined) frame = requestAnimationFrame(update);
    }

    // 只监听根节点、body 和直接子容器，避免长列表滚动时扫描整棵 DOM。
    const observer = new MutationObserver(watch);
    function watch() {
        observer.disconnect();
        const root = document.documentElement;
        if (mode === 'off') return;
        if (!root) {
            observer.observe(document, { childList: true });
            return;
        }
        if (mode === 'auto') {
            const attrs = { attributes: true, attributeFilter: [
                'class', 'style', 'data-theme', 'data-mode', 'data-color-mode', 'data-bs-theme'
            ] };
            observer.observe(root, { ...attrs, childList: true });
            if (document.body) {
                observer.observe(document.body, { ...attrs, childList: true });
                for (const el of document.body.children) {
                    if (el.matches('div, main, section, article')) observer.observe(el, attrs);
                }
            }
        }
        schedule();
    }

    function refresh() {
        observer.disconnect();
        for (const [target, event] of [
            [darkScheme, 'change'], [window, 'resize'], [window, 'pageshow'],
            [window, 'load'], [document, 'DOMContentLoaded']
        ]) {
            target.removeEventListener(event, watch);
            if (mode === 'auto') target.addEventListener(event, watch);
        }
        if (frame !== undefined) cancelAnimationFrame(frame);
        update();
        watch();
    }

    function save(rules) {
        GM_setValue(STORAGE_KEY, rules.sort());
        mode = modeFor(rules);
        refresh();
    }

    function setMode(next) {
        const rules = getRules().filter(rule => domainOf(rule) !== host);
        if (modeFor(rules) !== next) {
            rules.push(({ off: '!', auto: '', force: '+' })[next] + host);
        }
        save(rules);
        const label = { off: '已关闭', auto: '自动识别深色页面', force: '强制反色' };
        alert(host + ' — ' + label[mode]);
    }

    function editDomains() {
        const input = prompt(
            '每行一条，包含子域名，更具体的规则优先。\n' +
            'example.com 自动识别\n+dark.example.com 强制反色\n!docs.example.com 排除',
            getRules().join('\n')
        );
        if (input === null) return;
        const rules = new Map();
        for (const line of input.split(/[\n,]+/).map(s => s.trim()).filter(Boolean)) {
            const rule = normalizeRule(line);
            if (!rule) {
                alert('无效域名，列表未修改：' + line);
                return;
            }
            rules.set(domainOf(rule), rule);
        }
        save([...rules.values()]);
    }

    let menuState;
    let menuIds = [];

    function updateMenus() {
        const state = mode === 'auto'
            ? (style?.isConnected ? '自动·已反色' : '自动·未反色')
            : (mode === 'force' ? '强制反色' : '已关闭');
        if (state === menuState) return;

        // 状态变化时按原顺序重建菜单，避免重复或错位。
        for (const id of menuIds) GM_unregisterMenuCommand(id);
        const action = mode === 'off' ? '开启自动浅色模式' : '关闭浅色模式';
        const switchLabel = {
            off: '🔄 强制反色',
            auto: '🔄 切换为强制反色',
            force: '🤖 切换为自动识别'
        };
        menuIds = [
            GM_registerMenuCommand(`☀️ [${state}] ${action}`, () =>
                setMode(mode === 'off' ? 'auto' : 'off')),
            GM_registerMenuCommand(switchLabel[mode], () =>
                setMode(mode === 'force' ? 'auto' : 'force')),
            GM_registerMenuCommand('✏️ 编辑网站列表', editDomains),
            GM_registerMenuCommand('📋 查看网站列表', () => {
                const rules = getRules();
                alert(rules.length ? '网站规则（+ 强制，! 排除）：\n\n' + rules.join('\n') : '目前没有网站规则。');
            })
        ];
        menuState = state;
    }

    refresh();
})();
