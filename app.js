// client/app.js

// Configuration
const SIGNALING_SERVER = 'https://test-project1-eight.vercel.app'; // Change in prod

class KlicksApp {
    constructor() {
        this.socket = null;
        this.peerConnection = null;
        this.iceServers = [];
        this.roomCode = null;
        this.isInitiator = false;

        // UI Binding 
        this.ui = {
            viewLanding: document.getElementById('view-landing'),
            viewWaiting: document.getElementById('view-waiting'),
            viewWorkspace: document.getElementById('view-workspace'),
            btnCreate: document.getElementById('btn-create-room'),
            btnJoin: document.getElementById('btn-join-room'),
            btnCancel: document.getElementById('btn-cancel-room'),
            roomInput: document.getElementById('room-code-input'),
            displayCode: document.getElementById('display-room-code'),
            displayLink: document.getElementById('display-room-link'),
            qrContainer: document.getElementById('qr-container')
        };

        this.bindEvents();
        this.checkUrlForRoom();
    }

    bindEvents() {
        this.ui.btnCreate.addEventListener('click', () => this.createRoom());
        this.ui.btnJoin.addEventListener('click', () => {
            const code = this.ui.roomInput.value.trim().toUpperCase();
            if (code) this.joinRoom(code);
        });
        this.ui.btnCancel.addEventListener('click', () => this.cancelRoom());

        // Ensure UI script's basic click handlers don't override our real logic completely
        // We handle UI transitions ourselves as well.
    }

    switchView(viewId) {
        this.ui.viewLanding.classList.add('hidden');
        this.ui.viewWaiting.classList.add('hidden');
        this.ui.viewWorkspace.classList.add('hidden');

        if (viewId === 'workspace') {
            this.ui.viewWorkspace.classList.remove('hidden');
            this.ui.viewWorkspace.classList.add('grid');
        } else {
            this.ui['view' + viewId.charAt(0).toUpperCase() + viewId.slice(1)].classList.remove('hidden');
        }
    }

    connectSocket(callback) {
        if (!this.socket) {
            this.socket = io(SIGNALING_SERVER);

            this.socket.on('connect', () => {
                console.log('Connected to signaling server');
                if (callback) callback();
            });

            this.socket.on('peer-joined', this.handlePeerJoined.bind(this));
            this.socket.on('peer-left', this.handlePeerLeft.bind(this));
            this.socket.on('signal-offer', this.handleOffer.bind(this));
            this.socket.on('signal-answer', this.handleAnswer.bind(this));
            this.socket.on('signal-ice-candidate', this.handleIceCandidate.bind(this));
            this.socket.on('error-message', (data) => alert(data.message));
        } else if (this.socket.connected && callback) {
            callback();
        }
    }

    createRoom() {
        this.connectSocket(() => {
            this.socket.emit('create-room', (response) => {
                if (response.success) {
                    this.isInitiator = true;
                    this.roomCode = response.roomCode;
                    this.iceServers = response.iceServers;
                    this.updateWaitingUI();
                    this.switchView('waiting');
                } else {
                    alert(response.error);
                }
            });
        });
    }

    joinRoom(code) {
        this.connectSocket(() => {
            this.socket.emit('join-room', { roomCode: code }, (response) => {
                if (response.success) {
                    this.isInitiator = false;
                    this.roomCode = response.roomCode;
                    this.iceServers = response.iceServers;
                    // When joing successfully, jump straight to workspace, and prepare WebRTC
                    this.switchView('workspace');
                    // We wait for the existing peer to create the offer, which is triggered by 'peer-joined' on their side.
                } else {
                    alert(response.error);
                }
            });
        });
    }

    cancelRoom() {
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
        this.cleanupWebRTC();
        this.switchView('landing');
    }

    updateWaitingUI() {
        this.ui.displayCode.innerText = this.roomCode;

        const url = new URL(window.location.href);
        url.searchParams.set('room', this.roomCode);
        this.ui.displayLink.innerText = url.toString();

        if (window.generateQRCode) {
            window.generateQRCode(this.roomCode, this.ui.qrContainer);
        }
    }

    checkUrlForRoom() {
        if (window.getRoomFromUrl) {
            const code = window.getRoomFromUrl();
            if (code) {
                this.ui.roomInput.value = code;
                // Don't auto-join immediately to let user click the button with context
            }
        }
    }

    initWebRTC() {
        this.peerConnection = new RTCPeerConnection({ iceServers: this.iceServers });

        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.socket.emit('signal-ice-candidate', { candidate: event.candidate });
            }
        };

        this.peerConnection.onconnectionstatechange = () => {
            console.log('WebRTC State:', this.peerConnection.connectionState);
            if (this.peerConnection.connectionState === 'disconnected' ||
                this.peerConnection.connectionState === 'failed') {
                this.handlePeerLeft();
            }
        };

        // DataChannel setup will be handled in Phase 4 
        // We emit an event to notify Phase 4/5 code that connection is building
        document.dispatchEvent(new CustomEvent('webrtc-init', { detail: { pc: this.peerConnection, isInitiator: this.isInitiator } }));
    }

    async handlePeerJoined() {
        console.log('Peer joined. Initiating offer.');
        // Once peer joins, start the workspace view
        this.switchView('workspace');

        this.initWebRTC();

        try {
            const offer = await this.peerConnection.createOffer();
            await this.peerConnection.setLocalDescription(offer);
            this.socket.emit('signal-offer', { offer: this.peerConnection.localDescription });
        } catch (err) {
            console.error('Error creating offer:', err);
        }
    }

    async handleOffer(data) {
        console.log('Received offer, creating answer.');
        if (!this.peerConnection) this.initWebRTC();

        try {
            await this.peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answer = await this.peerConnection.createAnswer();
            await this.peerConnection.setLocalDescription(answer);
            this.socket.emit('signal-answer', { answer: this.peerConnection.localDescription });
        } catch (err) {
            console.error('Error handling offer:', err);
        }
    }

    async handleAnswer(data) {
        console.log('Received answer.');
        try {
            await this.peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        } catch (err) {
            console.error('Error handling answer:', err);
        }
    }

    async handleIceCandidate(data) {
        console.log('Received ICE candidate.');
        try {
            if (this.peerConnection) {
                await this.peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
            }
        } catch (err) {
            console.error('Error adding ICE candidate:', err);
        }
    }

    handlePeerLeft() {
        console.log('Peer left');
        alert('Peer disconnected.');
        this.cleanupWebRTC();
        if (this.isInitiator) {
            this.switchView('waiting');
        } else {
            this.switchView('landing');
        }
    }

    cleanupWebRTC() {
        if (this.peerConnection) {
            this.peerConnection.close();
            this.peerConnection = null;
        }
    }
}

// Start app
const app = new KlicksApp();
