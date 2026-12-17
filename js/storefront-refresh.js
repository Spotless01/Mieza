// Add verified official profile URLs here; blank entries are not shown.
const miezaSocialProfiles = { TikTok: '', Instagram: '', Threads: '', Facebook: '' };
const socialHosts = { TikTok: 'tiktok.com', Instagram: 'instagram.com', Threads: 'threads.net', Facebook: 'facebook.com' };
const socialIcons = { TikTok: '♪', Instagram: '◎', Threads: '@', Facebook: 'f' };
const socialList = document.getElementById('footerSocialLinks');
if (socialList) {
  for (const [name, value] of Object.entries(miezaSocialProfiles)) {
    if (!value) continue;
    try {
      const url = new URL(value);
      const host = url.hostname.toLowerCase();
      const allowed = socialHosts[name];
      if (url.protocol !== 'https:' || !(host === allowed || host.endsWith('.' + allowed) || (name === 'Threads' && (host === 'threads.com' || host.endsWith('.threads.com'))))) continue;
      const a = document.createElement('a');
      a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      const icon = document.createElement('span'); icon.textContent = socialIcons[name]; icon.setAttribute('aria-hidden','true');
      a.append(icon, document.createTextNode(name)); socialList.append(a);
    } catch (_) {}
  }
  document.getElementById('footerSocial').hidden = !socialList.children.length;
}
