// ==UserScript==
// @name         控制视频倍速
// @description  按住"→"键倍速播放, 松开"→"键恢复原速, 按"←"键回退5秒, 支持所有H5视频的网站
// @namespace    http://tampermonkey.net/
// @include     http://*
// @include     https://*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @version      2026.12.21.3
// @homepageURL  https://github.com/MR-HOWE/browser_scripts
// @updateURL    https://raw.githubusercontent.com/MR-HOWE/browser_scripts/main/accelerate_video.user.js
// @downloadURL  https://raw.githubusercontent.com/MR-HOWE/browser_scripts/main/accelerate_video.user.js
// ==/UserScript==

/*
 * 原作：Golden Right
 * 原作者：SkyJin
 * 原始来源：https://github.com/SkyJinXX/Golden-Right
 *
 * 修改者：Howe
 * 修改内容：合并各网站的视频控制逻辑，修复短按快进误改播放速度及右键与网站快捷键冲突。以及后续若干优化
 */

(function () {
    "use strict";

    let down_count = 0;
    let faster_rate = GM_getValue("faster_rate", 3);
    let normal_rate = 1;
    let add_time = GM_getValue("add_time", 5);
    let page_video;
    let accelerating = false;
    let shortcutsEnabled = true;
    let toggleMenu;
    const frameChannel = "golden-right/page-shortcuts";

    // 注册菜单命令
    GM_registerMenuCommand("⚙️ Golden Right Settings", showSettings);

    // 设置界面
    function showSettings() {
        const currentFasterRate = GM_getValue("faster_rate", 3);
        const currentAddTime = GM_getValue("add_time", 5);
        
        // 创建设置对话框 - 使用 DOM API 避免 TrustedHTML 问题
        const overlay = document.createElement('div');
        overlay.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%; 
            background: rgba(0,0,0,0.5); z-index: 999999; display: flex; 
            align-items: center; justify-content: center;
        `;
        
        const dialog = document.createElement('div');
        dialog.style.cssText = `
            background: white; padding: 25px; border-radius: 8px; 
            box-shadow: 0 4px 20px rgba(0,0,0,0.3); min-width: 400px; max-width: 500px;
            font-family: Arial, sans-serif; line-height: 1.6;
        `;
        
        // 标题
        const title = document.createElement('h3');
        title.textContent = 'Golden Right - Settings';
        title.style.cssText = 'margin-top: 0; color: #333;';
        dialog.appendChild(title);
        
        // 倍速设置区域
        const fasterRateDiv = document.createElement('div');
        fasterRateDiv.style.cssText = 'margin: 15px 0;';
        
        const fasterRateLabel = document.createElement('label');
        fasterRateLabel.textContent = 'Playback Speed Rate:';
        fasterRateLabel.style.cssText = 'display: block; margin-bottom: 5px; font-weight: bold;';
        fasterRateDiv.appendChild(fasterRateLabel);
        
        const fasterRateInput = document.createElement('input');
        fasterRateInput.type = 'number';
        fasterRateInput.id = 'fasterRate';
        fasterRateInput.value = currentFasterRate;
        fasterRateInput.min = '1';
        fasterRateInput.max = '10';
        fasterRateInput.step = '0.1';
        fasterRateInput.style.cssText = 'width: 100px; padding: 5px; border: 1px solid #ccc; border-radius: 3px;';
        fasterRateDiv.appendChild(fasterRateInput);
        
        const fasterRateHint = document.createElement('span');
        fasterRateHint.textContent = 'Recommended: 2-4x';
        fasterRateHint.style.cssText = 'color: #666; font-size: 12px; margin-left: 10px;';
        fasterRateDiv.appendChild(fasterRateHint);
        
        dialog.appendChild(fasterRateDiv);
        
        // 快进设置区域
        const addTimeDiv = document.createElement('div');
        addTimeDiv.style.cssText = 'margin: 15px 0;';
        
        const addTimeLabel = document.createElement('label');
        addTimeLabel.textContent = 'Skip Forward Seconds:';
        addTimeLabel.style.cssText = 'display: block; margin-bottom: 5px; font-weight: bold;';
        addTimeDiv.appendChild(addTimeLabel);
        
        const addTimeInput = document.createElement('input');
        addTimeInput.type = 'number';
        addTimeInput.id = 'addTime';
        addTimeInput.value = currentAddTime;
        addTimeInput.min = '1';
        addTimeInput.max = '60';
        addTimeInput.style.cssText = 'width: 100px; padding: 5px; border: 1px solid #ccc; border-radius: 3px;';
        addTimeDiv.appendChild(addTimeInput);
        
        const addTimeHint = document.createElement('span');
        addTimeHint.textContent = 'Seconds to skip when single-clicking right arrow';
        addTimeHint.style.cssText = 'color: #666; font-size: 12px; margin-left: 10px;';
        addTimeDiv.appendChild(addTimeHint);
        
        dialog.appendChild(addTimeDiv);
        
        // 使用说明区域
        const helpDiv = document.createElement('div');
        helpDiv.style.cssText = 'margin: 20px 0; padding: 10px; background: #f0f8ff; border-left: 4px solid #1e90ff; border-radius: 3px;';
        
        const helpTitle = document.createElement('strong');
        helpTitle.textContent = 'Usage Instructions:';
        helpDiv.appendChild(helpTitle);
        
        const helpBr1 = document.createElement('br');
        helpDiv.appendChild(helpBr1);
        
        const helpText1 = document.createTextNode('• Single-click right arrow → Skip forward by specified seconds');
        helpDiv.appendChild(helpText1);
        
        const helpBr2 = document.createElement('br');
        helpDiv.appendChild(helpBr2);
        
        const helpText2 = document.createTextNode('• Hold right arrow → Fast playback, release to restore normal speed');
        helpDiv.appendChild(helpText2);
        
        dialog.appendChild(helpDiv);
        
        // 按钮区域
        const buttonDiv = document.createElement('div');
        buttonDiv.style.cssText = 'text-align: right; margin-top: 20px;';
        
        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = 'Cancel';
        cancelBtn.style.cssText = 'margin-right: 10px; padding: 8px 15px; border: 1px solid #ccc; background: #f8f8f8; border-radius: 3px; cursor: pointer;';
        buttonDiv.appendChild(cancelBtn);
        
        const saveBtn = document.createElement('button');
        saveBtn.textContent = 'Save Settings';
        saveBtn.style.cssText = 'padding: 8px 15px; border: none; background: #4CAF50; color: white; border-radius: 3px; cursor: pointer;';
        buttonDiv.appendChild(saveBtn);
        
        dialog.appendChild(buttonDiv);
        
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);
        
        // 事件处理
        saveBtn.onclick = () => {
            const newFasterRate = parseFloat(fasterRateInput.value);
            const newAddTime = parseInt(addTimeInput.value);
            
            if (newFasterRate > 0 && newAddTime > 0) {
                GM_setValue("faster_rate", newFasterRate);
                GM_setValue("add_time", newAddTime);
                
                // 更新当前变量
                faster_rate = newFasterRate;
                add_time = newAddTime;
                
                alert('Settings saved! Please refresh the page for changes to take effect.');
                document.body.removeChild(overlay);
            } else {
                alert('Please enter valid values!');
            }
        };
        
        cancelBtn.onclick = () => {
            document.body.removeChild(overlay);
        };
        
        // 点击遮罩关闭
        overlay.onclick = (e) => {
            if (e.target === overlay) {
                document.body.removeChild(overlay);
            }
        };
    }

    const init = () => {
        window.addEventListener("message", syncFrame);
        window.addEventListener("click", onPlayerClick, true);
        window.addEventListener("fullscreenchange", () => {
            const root = document.fullscreenElement;
            if (!shortcutsEnabled || !root) return;
            requestAnimationFrame(() => {
                if (root !== document.fullscreenElement) return;
                const video = root.matches(videoSelector) ? root :
                    getPageVideo() || Array.from(root.querySelectorAll(videoSelector)).find(v => v.offsetWidth > 9);
                if (video) restorePlayerFocus(video, root);
            });
        }, true);
        if (window === window.top) {
            registerToggle();
        } else {
            window.parent.postMessage({ channel: frameChannel, request: true }, "*");
        }
        window.addEventListener("keydown", rewindEvent, true);
        window.addEventListener("keyup", rewindUpEvent, true);
        window.addEventListener("blur", cancelKeys);
        window.addEventListener("pagehide", cancelKeys);
        window.addEventListener("keydown", downEvent, true);
        window.addEventListener("keyup", upEvent, true);
    };
    const videoSelector = "video, bwp-video";
    const playerSelector = ".html5-video-player, .bpx-player-container, .video-js, .plyr, .dplayer, .art-video-player, xgplayer, .xgplayer";
    const controlSelector = "button, [role=button], [tabindex], .bpx-player-ctrl-btn, .vjs-control, .ytp-button, [class*=fullscreen i]";
    const editableSelector = "input, textarea, select, [role=slider], [role=textbox], [role=menu], [role=dialog]";

    // 网页全屏没有 fullscreenElement。只处理播放器内或覆盖在视频上的控件。
    function belongsToPlayer(control, video) {
        const player = document.fullscreenElement || video.closest(playerSelector);
        if (player?.contains(control) && player.contains(video)) return true;
        let ancestor = video.parentElement;
        while (ancestor && !ancestor.contains(control)) ancestor = ancestor.parentElement;
        if (!ancestor || ancestor === document.body || ancestor === document.documentElement) return false;
        const rect = video.getBoundingClientRect();
        const box = control.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        return rect.width > 9 && rect.height > 9 && control.contains(document.elementFromPoint(x, y)) &&
            x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }

    function restorePlayerFocus(video, source) {
        const active = document.activeElement;
        if (!shortcutsEnabled || !video.isConnected || !active ||
            active.isContentEditable || active.closest(editableSelector)) return;
        if (active === document.body) {
            if (!source) return;
        } else if (active === video) {
            // 浏览器原生控制栏的内部按钮也会被报告为 video。
            if (!video.controls) return;
            video.blur();
        } else if (active !== source &&
                   (!active.matches(controlSelector) || !belongsToPlayer(active, video))) {
            return;
        }
        if (!video.hasAttribute("tabindex")) video.tabIndex = -1;
        video.focus({ preventScroll: true });
    }

    function onPlayerClick(e) {
        if (!shortcutsEnabled || e.button !== 0 || !e.detail ||
            (e.pointerType && e.pointerType !== "mouse")) return;
        const target = e.composedPath()[0];
        if (target?.isContentEditable || target?.closest?.(editableSelector)) return;
        if (target?.matches?.("video[controls]")) {
            requestAnimationFrame(() => restorePlayerFocus(target, target));
            return;
        }
        const control = target?.closest?.(controlSelector);
        if (!control || control.matches(videoSelector)) return;
        for (let root = control.parentElement; root && root !== document.body; root = root.parentElement) {
            const videos = root.querySelectorAll(videoSelector);
            if (!videos.length) continue;
            const video = Array.from(videos).find(v => belongsToPlayer(control, v));
            if (video) requestAnimationFrame(() => restorePlayerFocus(video, control));
            return;
        }
    }

    let rewinding = false;
    function cancelKeys() {
        rewinding = false;
        down_count = 0;
        if (accelerating) {
            page_video.playbackRate = normal_rate;
            if (relativeEvent.shouldPrevent) relativeEvent.allow();
            accelerating = false;
        }
        page_video = undefined;
    }
    function sendState(frame) {
        frame.postMessage({ channel: frameChannel, enabled: shortcutsEnabled }, "*");
    }
    function setShortcuts(enabled) {
        shortcutsEnabled = enabled;
        if (!enabled) cancelKeys();
        for (let i = 0; i < window.frames.length; i++) sendState(window.frames[i]);
    }
    function syncFrame(event) {
        if (event.data?.channel !== frameChannel) return;
        if (event.data.request === true) {
            for (let i = 0; i < window.frames.length; i++) {
                if (window.frames[i] === event.source) {
                    sendState(event.source);
                    break;
                }
            }
        } else if (window !== window.top && event.source === window.parent &&
                   typeof event.data.enabled === "boolean") {
            setShortcuts(event.data.enabled);
        }
    }
    function registerToggle() {
        toggleMenu = GM_registerMenuCommand(
            shortcutsEnabled ? "临时关闭本页视频快捷键" : "恢复本页视频快捷键",
            () => {
                setShortcuts(!shortcutsEnabled);
                GM_unregisterMenuCommand(toggleMenu);
                registerToggle();
            }
        );
    }
    const stopRewindEvent = (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
    };
    const rewindEvent = (e) => {
        if (!shortcutsEnabled) return;
        if (e.key !== "ArrowLeft" && e.keyCode !== 37) return;
        if (rewinding) {
            stopRewindEvent(e);
            return;
        }
        const target = e.composedPath()[0];
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing ||
            target?.isContentEditable || target?.closest?.("input, textarea, select")) return;

        const video = getPageVideo();
        if (!video || !Number.isFinite(video.currentTime)) return;

        restorePlayerFocus(video);
        video.currentTime = Math.max(0, video.currentTime - 5);
        rewinding = true;
        stopRewindEvent(e);
        console.log("回退5秒");
    };
    const rewindUpEvent = (e) => {
        if ((e.key !== "ArrowLeft" && e.keyCode !== 37) || !rewinding) return;
        rewinding = false;
        stopRewindEvent(e);
    };
    const getPageVideo = () => {
        const fullscreen = document.fullscreenElement;
        let bestVideo;
        let largestArea = 0;
        for (const video of document.querySelectorAll(videoSelector)) {
            if (!checkPageVideo(video) || (fullscreen && !fullscreen.contains(video))) continue;

            const style = window.getComputedStyle(video);
            if (style.visibility !== "visible" || style.opacity === "0") continue;
            const rect = video.getBoundingClientRect();
            const width = Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0);
            const height = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
            const area = Math.max(0, width) * Math.max(0, height);
            if (area > largestArea) {
                bestVideo = video;
                largestArea = area;
            }
        }
        if (bestVideo) console.log("本次控制的视频元素", bestVideo);
        return bestVideo;
    };
    const checkPageVideo = (video) =>
        video?.isConnected && video.offsetWidth > 9 && !video.paused && !video.ended;
    const relativeEvent = {
        _stopper: (e) => e.stopPropagation(),
        // 目前针对腾讯视频
        shouldPrevent:
            location.origin.indexOf("qq.com") > -1 ||
            location.origin.indexOf("wetv.vip") > -1,
        prevent() {
            document.body.addEventListener("ratechange", this._stopper, true);
            document.body.addEventListener("timeupdate", this._stopper, true);
        },
        allow() {
            document.body.removeEventListener(
                "ratechange",
                this._stopper,
                true
            );
            document.body.removeEventListener(
                "timeupdate",
                this._stopper,
                true
            );
        },
    };
    const downEvent = (e) => {
        if (!shortcutsEnabled) return;
        if (e.key !== "ArrowRight" && e.keyCode !== 39) return;
        if (down_count === 0) {
            page_video = getPageVideo();
            if (!page_video) return;
            restorePlayerFocus(page_video);
        }
        // 在 window 捕获阶段接管，阻止播放器快捷键和浏览器默认动作。
        e.preventDefault();
        e.stopImmediatePropagation();

        // 计数+1
        down_count++;

        // 长按右键-开始
        if (down_count === 2) {
            if (checkPageVideo(page_video) || (page_video = getPageVideo())) {
                relativeEvent.shouldPrevent && relativeEvent.prevent();
                normal_rate = page_video.playbackRate;
                page_video.playbackRate = faster_rate;
                accelerating = true;
                console.log("加速播放中...");
            }
        }
    };
    const upEvent = (e) => {
        if ((e.key !== "ArrowRight" && e.keyCode !== 39) || down_count === 0) return;
        e.preventDefault();
        e.stopImmediatePropagation();

        // 单击右键时
        if (down_count === 1) {
            if (checkPageVideo(page_video) || (page_video = getPageVideo())) {
                page_video.currentTime += add_time;
                console.log("前进" + add_time + "秒");
            }
        }

        // 长按右键-结束
        if (accelerating && page_video) {
            page_video.playbackRate = normal_rate;
            relativeEvent.shouldPrevent && relativeEvent.allow();
        }
        accelerating = false;

        // 计数-重置
        down_count = 0;
    };

    init();
})();

