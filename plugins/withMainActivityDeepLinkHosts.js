const { withAndroidManifest } = require('@expo/config-plugins');

// Every deep link the app itself handles, expressed as a host so the scheme-only filter on
// MainActivity stops swallowing `hereapp://widget-voice`, which must open WidgetVoiceActivity
// directly instead of showing an app chooser.
const SCHEMES = ['hereapp', 'com.hereapp.notes'];
const HOSTS = ['add', 'item', 'notebook'];

function scopeMainActivityDeepLinks(androidManifest) {
  const application = androidManifest?.manifest?.application?.[0];
  if (!application) return androidManifest;

  const activity = (application.activity || []).find(
    (entry) => entry?.$?.['android:name'] === '.MainActivity'
  );
  if (!activity) return androidManifest;

  const viewFilters = (activity['intent-filter'] || []).filter((filter) =>
    (filter.action || []).some(
      (action) => action?.$?.['android:name'] === 'android.intent.action.VIEW'
    )
  );

  viewFilters.forEach((filter) => {
    filter.data = SCHEMES.flatMap((scheme) =>
      HOSTS.map((host) => ({ $: { 'android:scheme': scheme, 'android:host': host } }))
    );
  });

  return androidManifest;
}

module.exports = function withMainActivityDeepLinkHosts(config) {
  return withAndroidManifest(config, (configWithManifest) => {
    configWithManifest.modResults = scopeMainActivityDeepLinks(configWithManifest.modResults);
    return configWithManifest;
  });
};
