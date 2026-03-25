// client/clipboard.js

class ClipboardManager {
    constructor() {
        this.dataChannel = null;
        
        // UI
        this.chatInput = document.getElementById('chat-input');
        this.btnSendText = document.getElementById('btn-send-text');
        this.chatLog = document.getElementById('chat-log');
        
        // Listen for WebRTC initialization from app.js
        document.addEventListener('webrtc-init', this.onWebRTCInit.bind(this));
        
        this.bindEvents();
    }

    bindEvents() {
        this.btnSendText.addEventListener('click', () => this.sendText());
        this.chatInput.addEventListener('keypress', (e) => {
            if(e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendText();
            }
        });
        
        // Global Error catcher for channel
        this.chatLog.addEventListener('click', (e) => {
            if(e.target.classList.contains('copy-btn')) {
                const textNode = e.target.parentElement.nextElementSibling;
                const text = textNode.innerText;
                navigator.clipboard.writeText(text).then(() => {
                    const originalText = e.target.innerText;
                    e.target.innerText = "[COPIED!]";
                    setTimeout(() => e.target.innerText = originalText, 1500);
                }).catch(err => {
                    console.error('Failed to copy text: ', err);
                });
            }
        });
    }

    onWebRTCInit(e) {
        const { pc, isInitiator } = e.detail;

        if (isInitiator) {
            // Initiator creates the channel
            this.dataChannel = pc.createDataChannel('klicks-data-channel', {
                ordered: true
            });
            this.setupDataChannel();
        } else {
            // Receiver listens for the channel
            pc.ondatachannel = (event) => {
                this.dataChannel = event.channel;
                this.setupDataChannel();
                
                // Dispatch event so file handler also knows channel is ready
                document.dispatchEvent(new CustomEvent('datachannel-ready', { detail: { channel: this.dataChannel } }));
            };
        }
    }

    setupDataChannel() {
        this.dataChannel.onopen = () => {
            console.log('Data channel open');
            this.addSystemMessage("Data Channel OPEN. Ready for secure transfer.");
            if (this.dataChannel.readyState === 'open') {
                document.dispatchEvent(new CustomEvent('datachannel-ready', { detail: { channel: this.dataChannel } }));
            }
        };

        this.dataChannel.onclose = () => {
            console.log('Data channel closed');
            this.addSystemMessage("Data Channel CLOSED.");
        };

        this.dataChannel.onerror = (error) => {
            console.error('Data channel error:', error);
            this.addSystemMessage("Data Channel ERROR.");
        };

        // Listen for incoming messages
        this.dataChannel.onmessage = (event) => {
            try {
                // Determine if it's text JSON
                if (typeof event.data === 'string') {
                    const msg = JSON.parse(event.data);
                    if (msg.type === 'text-message') {
                        this.appendChatMessage('Remote', msg.content, false);
                    } else {
                        // Let file handler deal with its metadata
                    }
                }
            } catch (e) {
                // Not JSON (could be ArrayBuffer from file wrapper)
            }
        };
    }

    sendText() {
        const msg = this.chatInput.value.trim();
        if (msg) {
            if (this.dataChannel && this.dataChannel.readyState === 'open') {
                const payload = JSON.stringify({
                    type: 'text-message',
                    content: msg
                });
                this.dataChannel.send(payload);
                this.appendChatMessage('Local', msg, true);
                this.chatInput.value = '';
            } else {
                alert("Data channel not open yet. Please wait for peer.");
            }
        }
    }

    appendChatMessage(sender, text, isLocal) {
        const div = document.createElement('div');
        div.className = `p-3 w-[90%] border-l-4 ${isLocal ? 'bg-brand-surface border-brand-secondary ml-auto' : 'bg-brand-surfaceHighest border-brand-tertiary'} shadow-[2px_2px_0px_rgba(183,178,161,0.5)]`;
        
        let copyBtnHtml = !isLocal ? `<span class="copy-btn text-brand-tertiary cursor-pointer hover:underline">[COPY]</span>` : '';
        
        div.innerHTML = `
            <div class="text-[0.6rem] uppercase tracking-widest text-brand-primary mb-1 border-b border-brand-outlineVariant/15 pb-1 flex justify-between items-center">
                <span>[${sender}] <span class="text-brand-onSurface/50 text-[0.5rem] ml-2">${new Date().toLocaleTimeString()}</span></span>
                ${copyBtnHtml}
            </div>
            <div class="text-brand-onSurface break-words mt-1 whitespace-pre-wrap">${this.escapeHTML(text)}</div>
        `;
        this.chatLog.appendChild(div);
        this.chatLog.scrollTop = this.chatLog.scrollHeight;
    }

    addSystemMessage(text) {
        const div = document.createElement('div');
        div.className = "text-brand-primary text-xs italic";
        div.innerText = "> System: " + text;
        this.chatLog.appendChild(div);
        this.chatLog.scrollTop = this.chatLog.scrollHeight;
    }

    escapeHTML(str) {
        return str.replace(/[&<>'"]/g, 
            tag => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                "'": '&#39;',
                '"': '&quot;'
            }[tag] || tag)
        );
    }
}

// Start
new ClipboardManager();
