// client/ui.js
// Basic UI state transitions and interactivity testing for Phase 1.

document.addEventListener('DOMContentLoaded', () => {
    
    // View References
    const viewLanding = document.getElementById('view-landing');
    const viewWaiting = document.getElementById('view-waiting');
    const viewWorkspace = document.getElementById('view-workspace');

    // Button References
    const btnCreateRoom = document.getElementById('btn-create-room');
    const btnJoinRoom   = document.getElementById('btn-join-room');
    const btnCancelRoom = document.getElementById('btn-cancel-room');
    const roomCodeInput = document.getElementById('room-code-input');

    // UI Helper to switch views
    function switchView(viewId) {
        viewLanding.classList.add('hidden');
        viewWaiting.classList.add('hidden');
        viewWorkspace.classList.add('hidden');

        // Show the requested view
        if(viewId === 'landing') viewLanding.classList.remove('hidden');
        if(viewId === 'waiting') viewWaiting.classList.remove('hidden');
        if(viewId === 'workspace') {
            viewWorkspace.classList.remove('hidden');
            viewWorkspace.classList.add('grid');
        }
    }

    // Real logic now handled in app.js

    // Real chat logic now handled in clipboard.js

    // Drag and Drop UI 
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('bg-brand-surfaceContainerHigh', 'border-brand-secondary');
        dropZone.classList.add('dropping');
    });

    ['dragleave', 'dragend'].forEach(type => {
        dropZone.addEventListener(type, (e) => {
            e.preventDefault();
            dropZone.classList.remove('bg-brand-surfaceContainerHigh', 'border-brand-secondary', 'dropping');
        });
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('bg-brand-surfaceContainerHigh', 'border-brand-secondary', 'dropping');
    });

    dropZone.addEventListener('click', () => {
        fileInput.click();
    });
    switchView('landing');
});
