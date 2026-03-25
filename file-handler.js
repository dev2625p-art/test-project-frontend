// client/file-handler.js

class FileHandler {
    constructor() {
        this.dataChannel = null;
        
        // Configuration
        this.CHUNK_SIZE = 16 * 1024; // 16KB per chunk (optimal for WebRTC)
        this.MAX_BUFFER = 1 * 1024 * 1024; // 1MB buffer backpressure threshold
        
        // State
        this.incomingFile = null;
        this.receivedChunks = [];
        this.receivedBytes = 0;
        this.transferUIElements = new Map(); // Track UI elements per file

        // DOM Elements
        this.dropZone = document.getElementById('drop-zone');
        this.fileInput = document.getElementById('file-input');
        this.transferList = document.getElementById('transfer-list');

        // Bindings
        document.addEventListener('datachannel-ready', (e) => this.onDataChannelReady(e.detail.channel));
        this.bindUIEvents();
    }

    onDataChannelReady(channel) {
        this.dataChannel = channel;
        // Listen to messages for file chunking
        this.dataChannel.addEventListener('message', this.handleIncomingData.bind(this));
        console.log("File Handler: DataChannel mounted");
    }

    bindUIEvents() {
        // UI Drag and Drop is partially handled by ui.js for visual states
        // But we intercept the actual file drop
        this.dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            this.handleFilesSelect(e.dataTransfer.files);
        });

        this.fileInput.addEventListener('change', () => {
            if (this.fileInput.files.length) {
                this.handleFilesSelect(this.fileInput.files);
            }
        });
    }

    handleFilesSelect(files) {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            alert("Secure tunnel not established. Wait for peer connection.");
            return;
        }

        Array.from(files).forEach(file => {
            this.sendFile(file);
        });
    }

    async sendFile(file) {
        // 1. Create UI for outgoing file
        const uiCtx = this.createTransferUI(file.name, file.size, 'Sending');

        // 2. Send metadata
        const metaPayload = JSON.stringify({
            type: 'file-metadata',
            name: file.name,
            size: file.size,
            mimeType: file.type || 'application/octet-stream' // Fallback for unknown
        });
        this.dataChannel.send(metaPayload);

        // 3. Read array buffer
        const buffer = await file.arrayBuffer();
        let offset = 0;

        // 4. Send chunks with backpressure handling
        const sendLoop = () => {
            if (this.dataChannel.readyState !== 'open') return;

            // Wait if buffer is full
            while (offset < buffer.byteLength) {
                if (this.dataChannel.bufferedAmount > this.MAX_BUFFER) {
                    // Backpressure active, wait for drain event
                    const listener = () => {
                        this.dataChannel.removeEventListener('bufferedamountlow', listener);
                        sendLoop();
                    };
                    this.dataChannel.addEventListener('bufferedamountlow', listener);
                    return;
                }

                // Slice array buffer
                const chunk = buffer.slice(offset, offset + this.CHUNK_SIZE);
                this.dataChannel.send(chunk);
                
                offset += chunk.byteLength;
                
                // Update UI every few chunks instead of every 16kb
                if (offset % (this.CHUNK_SIZE * 10) === 0 || offset === buffer.byteLength) {
                    this.updateProgressUI(uiCtx, offset, buffer.byteLength);
                }
            }

            // 5. Done sending
            if (offset === buffer.byteLength) {
                const completePayload = JSON.stringify({
                    type: 'file-complete',
                    name: file.name
                });
                this.dataChannel.send(completePayload);
                this.markTransferCompleteUI(uiCtx);
            }
        };

        // Start transmission
        sendLoop();
    }

    handleIncomingData(event) {
        // Check if string (metadata) or ArrayBuffer (binary chunk)
        if (typeof event.data === 'string') {
            try {
                const msg = JSON.parse(event.data);
                
                if (msg.type === 'file-metadata') {
                    console.log('Receiving file:', msg.name);
                    this.incomingFile = {
                        name: msg.name,
                        size: msg.size,
                        mimeType: msg.mimeType
                    };
                    this.receivedChunks = [];
                    this.receivedBytes = 0;
                    
                    // Creates UI tracking context
                    const uiCtx = this.createTransferUI(msg.name, msg.size, 'Receiving');
                    this.transferUIElements.set(msg.name, uiCtx);
                } 
                else if (msg.type === 'file-complete') {
                    console.log('File complete:', msg.name);
                    this.assembleAndDownload();
                    const uiCtx = this.transferUIElements.get(msg.name);
                    if(uiCtx) this.markTransferCompleteUI(uiCtx);
                }
            } catch(e) { /* ignore JSON parse errors for text chats */ }
        } 
        else if (event.data instanceof ArrayBuffer) {
            // It's a binary file chunk
            this.receivedChunks.push(event.data);
            this.receivedBytes += event.data.byteLength;
            
            // Update UI
            if (this.incomingFile) {
                const uiCtx = this.transferUIElements.get(this.incomingFile.name);
                if (uiCtx && (this.receivedBytes % (this.CHUNK_SIZE * 10) === 0 || this.receivedBytes === this.incomingFile.size)) {
                    this.updateProgressUI(uiCtx, this.receivedBytes, this.incomingFile.size);
                }
            }
        }
    }

    assembleAndDownload() {
        if (!this.incomingFile) return;

        const blob = new Blob(this.receivedChunks, { type: this.incomingFile.mimeType });
        const url = URL.createObjectURL(blob);
        
        // Auto download
        const a = document.createElement('a');
        a.href = url;
        a.download = this.incomingFile.name;
        document.body.appendChild(a);
        a.click();
        
        setTimeout(() => {
            URL.revokeObjectURL(url);
            document.body.removeChild(a);
        }, 1000);

        // Reset state for next file
        this.incomingFile = null;
        this.receivedChunks = [];
        this.receivedBytes = 0;
    }

    /* ---- UI Rendering for Transfers ---- */
    
    createTransferUI(fileName, totalSize, direction) {
        // Clean empty state if present
        if(this.transferList.children[0] && this.transferList.children[0].innerText.includes('NO ACTIVE')) {
            this.transferList.innerHTML = '';
        }

        const sizeInMB = (totalSize / (1024 * 1024)).toFixed(2);
        const fileItem = document.createElement('div');
        fileItem.className = "flex flex-col gap-2 p-3 bg-brand-inverseSurface border border-brand-outlineVariant/20 relative z-10 transition-none";
        
        fileItem.innerHTML = `
            <div class="flex justify-between items-end text-[0.6875rem] font-bold uppercase tracking-[0.1rem] text-brand-primary mb-1">
                <span>[${direction}]</span>
                <span class="status-label text-brand-tertiary">0%</span>
            </div>
            <div class="flex justify-between items-end text-xs font-bold uppercase tracking-widest relative z-10">
              <span class="truncate pr-4 text-brand-primaryFixed" title="${fileName}">${fileName}</span>
              <span class="text-brand-secondaryContainer whitespace-nowrap">${sizeInMB} MB</span>
            </div>
            <!-- Segmented Progress -->
            <div class="h-4 w-full flex gap-1 p-0.5 relative z-10 progress-container bg-brand-inverseSurface border border-brand-outlineVariant/20 mt-1">
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
                <div class="h-full flex-1 bg-brand-surfaceContainerHighest/10"></div>
            </div>
        `;
        
        this.transferList.appendChild(fileItem);
        // Scroll to newest
        this.transferList.scrollTop = this.transferList.scrollHeight;

        return {
            element: fileItem,
            segments: Array.from(fileItem.querySelectorAll('.progress-container > div')),
            statusText: fileItem.querySelector('.status-label')
        };
    }

    updateProgressUI(uiCtx, currentBytes, totalBytes) {
        if (!uiCtx) return;
        const percentage = Math.min((currentBytes / totalBytes) * 100, 100);
        
        // Update text
        uiCtx.statusText.innerText = Math.round(percentage) + '%';
        
        // Update segments (10 segments = 10% each)
        const filledSegments = Math.floor(percentage / 10);
        
        for (let i = 0; i < uiCtx.segments.length; i++) {
            if (i < filledSegments) {
                uiCtx.segments[i].className = "h-full flex-1 bg-brand-secondary progress-segment";
            }
        }
    }

    markTransferCompleteUI(uiCtx) {
        if (!uiCtx) return;
        uiCtx.statusText.innerText = 'DONE';
        uiCtx.statusText.className = 'status-label text-brand-secondary';
        uiCtx.element.querySelector('.text-brand-primaryFixed').classList.add('text-brand-secondary');
        
        // Fill all segments just to be sure
        uiCtx.segments.forEach(seg => {
            seg.className = "h-full flex-1 bg-brand-secondary";
        });
        
        // Flash effect
        uiCtx.element.classList.add('bg-brand-surfaceContainerHigh');
        setTimeout(() => {
            uiCtx.element.classList.remove('bg-brand-surfaceContainerHigh');
        }, 500);
    }
}

// Global initialization
new FileHandler();
