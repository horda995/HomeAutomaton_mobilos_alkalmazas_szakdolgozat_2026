/**
 * Expo config plugin so Android trusts our own MQTT CA (for wss:// to the local Mosquitto).
 * On prebuild it copies assets/certs/mqtt_ca.crt into res/raw, writes a network security
 * config (system CAs + ours, cleartext only to localhost for the dev server) and hooks it
 * into the manifest.
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const CA_SOURCE = 'assets/certs/mqtt_ca.crt';

const NETWORK_SECURITY_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
            <certificates src="@raw/mqtt_ca" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
        <domain includeSubdomains="false">10.0.2.2</domain>
    </domain-config>
</network-security-config>
`;

function withMqttCaFiles(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res');
      fs.mkdirSync(path.join(res, 'raw'), { recursive: true });
      fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
      fs.copyFileSync(path.join(root, CA_SOURCE), path.join(res, 'raw/mqtt_ca.crt'));
      fs.writeFileSync(path.join(res, 'xml/network_security_config.xml'), NETWORK_SECURITY_CONFIG);
      return cfg;
    },
  ]);
}

function withMqttCaManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    return cfg;
  });
}

module.exports = function withMqttCa(config) {
  return withMqttCaManifest(withMqttCaFiles(config));
};
