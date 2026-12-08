"""Launch qualification browsers without outbound background HTTP(S).

The application is already protected by its own CSP. Page request routing
does not cover browser update/telemetry services, so the browser itself also
uses an explicit rejecting loopback proxy. This helper changes the test
environment only, never the application or its output. Playwright uses a
local pipe; file:, data: and blob: application assets need no proxy access.
"""

OFFLINE_PROXY = "http://127.0.0.1:9"

FIREFOX_PREFS = {
    "app.update.auto": False,
    "app.update.enabled": False,
    "app.update.service.enabled": False,
    "app.update.url": "",
    "browser.search.update": False,
    "extensions.update.enabled": False,
    "extensions.systemAddon.update.enabled": False,
    "extensions.blocklist.enabled": False,
    "datareporting.healthreport.uploadEnabled": False,
    "datareporting.policy.dataSubmissionEnabled": False,
    "toolkit.telemetry.enabled": False,
    "toolkit.telemetry.unified": False,
    "toolkit.telemetry.server": "http://127.0.0.1:9",
    "app.normandy.enabled": False,
    "app.shield.optoutstudies.enabled": False,
    "services.settings.server": "http://127.0.0.1:9",
    "browser.newtabpage.activity-stream.feeds.telemetry": False,
    "browser.newtabpage.activity-stream.telemetry": False,
    "browser.safebrowsing.downloads.enabled": False,
    "browser.safebrowsing.malware.enabled": False,
    "browser.safebrowsing.phishing.enabled": False,
    "network.captive-portal-service.enabled": False,
    "network.connectivity-service.enabled": False,
    "network.trr.mode": 5,
    "network.dns.disablePrefetch": True,
    "network.prefetch-next": False,
    "network.http.speculative-parallel-limit": 0,
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": 9,
    "network.proxy.ssl": "127.0.0.1",
    "network.proxy.ssl_port": 9,
    "network.proxy.no_proxies_on": "",
    "network.proxy.failover_direct": False,
    "network.proxy.allow_hijacking_localhost": True,
}


def launch_options(browser, executable=None):
    if browser not in ("chromium", "firefox"):
        raise ValueError("Only the qualified Chromium and Firefox engines are supported")
    options = dict(headless=True, proxy=dict(server=OFFLINE_PROXY, bypass=""))
    if executable:
        options["executable_path"] = str(executable)
    if browser == "firefox":
        options["firefox_user_prefs"] = dict(FIREFOX_PREFS)
    else:
        options["args"] = ["--no-sandbox", "--disable-background-networking",
                           "--disable-component-update", "--disable-domain-reliability",
                           "--disable-sync", "--no-first-run"]
    return options
