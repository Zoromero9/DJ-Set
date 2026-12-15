const { app, BrowserWindow, Menu, session, systemPreferences } = require('electron');
const { startServer } = require('./crossfader.js');

let mainWindow = null;
let serverHandle = null;

function setupPermissions() {
    const isLocal = origin => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin || '');

    session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) => {
        if (permission === 'media' && isLocal(requestingOrigin)) return true;
        return false;
    });

    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
        if (permission === 'media' && isLocal(details.requestingUrl || '')) {
            if (process.platform === 'darwin' && systemPreferences.askForMediaAccess) {
                systemPreferences.askForMediaAccess('microphone').then(ok => callback(ok)).catch(() => callback(false));
                return;
            }
            callback(true);
            return;
        }
        callback(false);
    });
}

function setupMenu() {
    if (process.platform === 'darwin') {
        const template = [
            { role: 'appMenu' },
            { role: 'editMenu' },
            { role: 'windowMenu' }
        ];
        Menu.setApplicationMenu(Menu.buildFromTemplate(template));
    } else {
        // Remove menu bar on Windows/Linux so Alt shortcuts never focus a menu bar
        Menu.setApplicationMenu(null);
    }
}

async function createWindow() {
    if (!serverHandle) {
        serverHandle = await startServer(Number(process.env.PORT) || 8000);
    }

    mainWindow = new BrowserWindow({
        width: 1360,
        height: 860,
        minWidth: 900,
        minHeight: 650,
        show: process.env.SMOKE_TEST !== '1',
        title: 'DJ Set Complete',
        backgroundColor: '#0d0f14',
        autoHideMenuBar: true,
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    mainWindow.loadURL(serverHandle.localUrl);
    if (process.env.SMOKE_TEST === '1') {
        mainWindow.webContents.once('did-finish-load', () => {
            console.log('ELECTRON_OK', mainWindow.webContents.getURL());
            app.quit();
        });
    }
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

app.whenReady().then(async () => {
    setupMenu();
    setupPermissions();
    await createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow().catch(err => console.error('Failed to reopen window:', err));
        }
    });
}).catch(err => {
    console.error('Electron startup failed:', err);
    app.quit();
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', async () => {
    if (serverHandle) {
        const handle = serverHandle;
        serverHandle = null;
        await handle.close().catch(() => {});
    }
});
