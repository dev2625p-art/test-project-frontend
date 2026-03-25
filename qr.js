// client/qr.js

/**
 * Generate a QR code using qrcode.js library
 * @param {string} roomCode 
 * @param {HTMLElement} container 
 */
function generateQRCode(roomCode, container) {
  // Clear previous contents
  container.innerHTML = '';

  // Get current complete URL with room query param
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomCode);
  const joinUrl = url.toString();

  // Generate QR using qrcodejs API
  new QRCode(container, {
    text: joinUrl,
    width: 190,
    height: 190,
    colorDark: '#5f5e5e',
    colorLight: '#e8e2d1',
    correctLevel: QRCode.CorrectLevel.M
  });
}

function getRoomFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get('room')?.toUpperCase().trim() || null;
}
