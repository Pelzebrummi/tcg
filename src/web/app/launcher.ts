/** What WebView2 offers to a page. Only the window of the Windows program has it, see desktop/launcher. */
interface WebView {
  postMessage(message: string): void;
}

const webView = (): WebView | undefined => (window as { chrome?: { webview?: WebView } }).chrome?.webview;

/** True in the window of the Windows program. */
export const hasLauncher = (): boolean => webView() !== undefined;

/** Lets the launcher show where the collection lies, and move it. */
export const showFolders = (): void => webView()?.postMessage('folders');

/** Lets the launcher show the code a phone opens Kartei with. Only it knows the address of this computer. */
export const connectPhone = (): void => webView()?.postMessage('phone');
