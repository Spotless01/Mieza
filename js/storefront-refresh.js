// Add verified official profile URLs here; blank entries are not shown.
const miezaSocialProfiles = { TikTok: 'https://tiktok.com/@miezamarketplace', Instagram: 'https://www.instagram.com/miezamarketplace?utm_source=qr&gwpx=YnV5NDd5MG44OTZ2', Threads: 'https://www.threads.com/@miezamarketplace', Facebook: 'https://www.facebook.com/share/1EDVEzpDuy/', X: 'https://x.com/miezaghana' };
const socialHosts = { TikTok: 'tiktok.com', Instagram: 'instagram.com', Threads: 'threads.net', Facebook: 'facebook.com', X: 'x.com' };
const socialIcons = { TikTok: '♪', Instagram: '◎', Threads: '@', Facebook: 'f', X: '𝕏' };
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
