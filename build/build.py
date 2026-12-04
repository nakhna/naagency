#!/usr/bin/env python3
"""N.A. Agency website — 4 bhasha ke alag pages banata hai (SEO ke liye).
Chalana:  node export.js ../src/index.html data.json && python3 build.py ../src/index.html data.json ../docs <SITE url>
Har page me us bhasha ki likhai pehle se HTML me hoti hai, taaki Google use padh sake."""
import json, re, sys, html, shutil, os

SRC, DATA, DIST, SITE = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].rstrip('/') + '/'
src = open(SRC, encoding='utf-8').read()
D = json.load(open(DATA, encoding='utf-8'))
KEYS, DICT = D['KEYS'], {'hi': D['HI'], 'en': D['EN'], 'ur': D['UR']}
GP = 'https://share.google/ywbobnb9abAQ3GUZG'

LANGS = {
  'en': dict(path='', lang='en', dir='ltr', cls='', loc='en_IN',
    title='N.A. Agency | Website Design, App Development &amp; Hindi AI Voice Assistant',
    desc='Your shop’s own tech team: website design and app development, Android and Windows apps, restaurant and grocery billing software, and Jarvis — a Hindi-speaking AI voice assistant for shops. GST bills, stock alerts, QR ordering and Google Business Profile, all in one place. Free demo: +91 78601 99955.',
    h1='Your business now listens to your voice'),
  'hg': dict(path='hinglish/', lang='hi-Latn', dir='ltr', cls='', loc='hi_IN',
    title='N.A. Agency | Website, App aur Jarvis AI Assistant banwaiye',
    desc='Aapki dukaan ki apni tech team: website banwaiye, Android aur Windows app banwaiye, aur dukaan ke liye Hindi me bolne wala AI assistant Jarvis. Billing, stock, udhaar, GST bill, QR order aur Google profile — sab ek hi jagah. Free demo: +91 78601 99955.',
    h1='Aapka business, ab aapki awaaz sunega'),
  'hi': dict(path='hi/', lang='hi', dir='ltr', cls='hi', loc='hi_IN',
    title='N.A. एजेंसी | वेबसाइट, ऐप और हिंदी AI वॉइस असिस्टेंट (जार्विस)',
    desc='आपकी दुकान की अपनी टेक टीम: वेबसाइट और ऐप बनवाइए, और दुकान के लिए हिंदी में बोलने वाला AI असिस्टेंट जार्विस। बिलिंग, स्टॉक, उधार, GST बिल, QR ऑर्डर और गूगल प्रोफ़ाइल — सब एक ही जगह। फ़्री डेमो: +91 78601 99955.',
    h1='आपका बिज़नेस, अब आपकी आवाज़ सुनेगा'),
  'ur': dict(path='ur/', lang='ur', dir='rtl', cls='ur', loc='ur_IN',
    title='N.A. ایجنسی | ویب سائٹ، ایپ اور AI وائس اسسٹنٹ (جاروِس)',
    desc='آپ کی دکان کی اپنی ٹیک ٹیم: ویب سائٹ اور ایپ بنوائیے، اور دکان کے لیے بولنے والا AI اسسٹنٹ جاروِس۔ بلنگ، اسٹاک، ادھار، GST بل، کیو آر آرڈر اور گوگل پروفائل — سب ایک ہی جگہ۔ مفت ڈیمو: +91 78601 99955۔',
    h1='آپ کا بزنس، اب آپ کی آواز سنے گا'),
}
FAQ = [
 ('Mujhe website ya app banwani hai, shuru kaise karun?', 'Bas WhatsApp ya call kijiye. Pehli baat-cheet me aapki zaroorat samajhkar likhit plan dete hain, aur aapki manzoori ke baad hi kaam shuru hota hai.'),
 ('Aap mere shehar me nahi hain, phir bhi kaam ho jayega?', 'Bilkul. Saari baat phone aur WhatsApp par hoti hai: likhit plan, har kadam par aapki manzoori, launch ke baad bhi saath. Aapko dukaan chhod kar kahin nahi jaana padega.'),
 ('Kya Jarvis aur app Hindi me chalte hain?', 'Haan. Jarvis Hindi me sunta aur bolta hai, aur app aapki dukaan ke naam aur logo ke saath aata hai.'),
 ('Kya yeh mobile aur computer dono par chalega?', 'Haan, Android phone aur Windows computer dono par. Ek par kiya kaam doosre par bhi dikhta hai.'),
 ('Kaun-kaun si dukaan ke liye yeh sahi hai?', 'Restaurant, dhaba, kirana, medical store aur doosre chhote-bade business ke liye. Har dukaan ke sawaal-jawaab alag hote hain.'),
 ('Kharcha kitna aayega?', 'Yeh aapki zaroorat par nirbhar hai — chhoti website se lekar poore Jarvis tak. Pehli baat-cheet free hai; usi me kaam aur daam dono saaf ho jaate hain.'),
 ('Launch ke baad badlaav ya madad milegi?', 'Haan. Launch ke baad bhi update aur madad dete hain, taaki aapka kaam kabhi na ruke.'),
]
TAGS = 'h1|h2|h3|p|li|a|span|summary|b|button|small|option|legend'

def tr(lang, key):
    return key if lang == 'hg' else DICT[lang][key]

def text(htmlfrag):
    return html.unescape(re.sub(r'<[^>]+>', '', htmlfrag)).strip()

def url(lang):
    return SITE + LANGS[lang]['path']

# Body (sirf HTML hissa, script nahi) me sthir likhai ko mark aur anuvaad karna
cut = src.index('\n<script>\n{')
BODY0, TAIL = src[:cut], src[cut:]
counts = {}

def build(lang):
    L = LANGS[lang]
    body = BODY0
    # lambi likhai pehle, taaki andar ke chhote hisse (jaise <b>Jarvis</b>) alag se na badlen
    for n, key in sorted(enumerate(KEYS), key=lambda t: -len(t[1])):
        alt = '|'.join(re.escape(v) for v in dict.fromkeys([key, key.replace('"', '&quot;')]))
        pat = re.compile(r'<(' + TAGS + r')(\s[^>]*)?>(?:' + alt + r')</\1>')
        def sub(m):
            counts[key] = counts.get(key, 0) + 1
            attrs = m.group(2) or ''
            return '<%s%s data-t="%d">%s</%s>' % (m.group(1), attrs, n, tr(lang, key), m.group(1))
        body = pat.sub(sub, body)
    # <html>
    cls = (' class="%s"' % L['cls']) if L['cls'] else ''
    body = body.replace('<html lang="hi-Latn">', '<html lang="%s" dir="%s"%s data-lang="%s">' % (L['lang'], L['dir'], cls, lang), 1)
    # title + description + og
    body = re.sub(r'<title>.*?</title>', '<title>%s</title>' % L['title'], body, count=1)
    body = re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="%s">' % html.escape(L['desc'], quote=True), body, count=1)
    body = re.sub(r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="%s">' % L['title'].replace('&amp;', '&amp;'), body, count=1)
    body = re.sub(r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="%s">' % html.escape(L['desc'], quote=True), body, count=1)
    body = re.sub(r'<meta property="og:locale" content="[^"]*">\n(<meta property="og:locale:alternate" content="[^"]*">\n)*', '<meta property="og:locale" content="%s">\n' % L['loc'], body, count=1)
    # head links: canonical, hreflang, icons, og image, site
    alts = ''.join('<link rel="alternate" hreflang="%s" href="%s">' % (h, url(k)) for k, h in (('en', 'en'), ('hi', 'hi'), ('ur', 'ur')))
    alts += '<link rel="alternate" hreflang="x-default" href="%s">' % url('en')
    links = ('<meta name="na-site" content="%s">' % SITE +
             '<link rel="canonical" href="%s">' % url(lang) + alts +
             '<link rel="icon" type="image/svg+xml" href="%sfavicon.svg">' % SITE +
             '<link rel="apple-touch-icon" href="%sapple-touch-icon.png">' % SITE +
             '<meta property="og:url" content="%s">' % url(lang) +
             '<meta property="og:image" content="%sog.jpg">' % SITE +
             '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' +
             '<meta name="twitter:card" content="summary_large_image">' +
             ('<meta name="na-scene" content="%d">' % SCENE_N if SCENE_N else ''))
    if lang == 'en':  # lautne wale visitor ko unki chuni bhasha par bhejna (Google par asar nahi)
        links += ("<script>try{var p=localStorage.getItem('na-lang'),m={hg:'hinglish/',hi:'hi/',ur:'ur/'};"
                  "if(m[p]&&location.href.indexOf('%s')===0)location.replace('%s'+m[p]+location.hash)}catch(e){}</script>" % (SITE, SITE))
    body = re.sub(r'<!--NA:HEADLINKS-->.*?<!--/NA:HEADLINKS-->', links, body, count=1, flags=re.S)
    # FAQ structured data in this language
    faq = {"@context": "https://schema.org", "@type": "FAQPage", "inLanguage": L['lang'], "mainEntity": [
        {"@type": "Question", "name": text(tr(lang, q)), "acceptedAnswer": {"@type": "Answer", "text": text(tr(lang, a))}} for q, a in FAQ]}
    body = re.sub(r'(<script type="application/ld\+json">\n)\{"@context": "https://schema.org", "@type": "FAQPage".*?(\n</script>)',
                  lambda m: m.group(1) + json.dumps(faq, ensure_ascii=False) + m.group(2), body, count=1, flags=re.S)
    body = body.replace('"@type":"ProfessionalService","name":"N.A. Agency",',
                        '"@type":"ProfessionalService","name":"N.A. Agency","url":"%s","image":"%sog.jpg",' % (SITE, SITE), 1)
    # services list (Google + screen reader) in this language
    sfx = {'hg': ('t', 'k', 'd'), 'hi': ('th', 'kh', 'dh'), 'en': ('te', 'ke', 'de'), 'ur': ('tu', 'ku', 'du')}[lang]
    sr = '<ul class="sr">' + ''.join('<li><h3>%s — %s</h3><p>%s</p></li>' % (x[sfx[0]], x[sfx[1]], x[sfx[2]]) for x in D['SV']) + '</ul>'
    body = re.sub(r'<ul class="sr">.*?</ul>', lambda m: sr, body, count=1, flags=re.S)
    # hero heading for crawlers
    body = body.replace('<h1 id="tw" aria-label="Aapka business, ab aapki awaaz sunega"><span class="sr" id="twsr">Aapka business, ab aapki awaaz sunega</span>',
                        '<h1 id="tw" aria-label="%s"><span class="sr" id="twsr">%s</span>' % (L['h1'], L['h1']), 1)
    out = os.path.join(DIST, L['path'], 'index.html')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'w', encoding='utf-8').write(body + TAIL)
    return out

# asli video scene (Novu jaisa): src/scene/scene.mp4 ho to uske frames docs/scene/ me (computer ke liye d/, phone ke liye m/)
import subprocess
SCENE = os.path.join(os.path.dirname(os.path.abspath(SRC)), 'scene', 'scene.mp4')
SCENE_DIR = os.path.join(DIST, 'scene')
SCENE_N = 0
if os.path.isdir(SCENE_DIR):
    shutil.rmtree(SCENE_DIR)
if os.path.exists(SCENE) and shutil.which('ffmpeg'):
    dur = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', SCENE], capture_output=True, text=True).stdout.strip()
    fps = min(24.0, 120.0 / max(float(dur or 5), 0.1))
    for sub, w, q in (('d', 1280, 72), ('m', 720, 68)):
        os.makedirs(os.path.join(SCENE_DIR, sub))
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', SCENE, '-vf', 'fps=%.4f,scale=%d:-2' % (fps, w), '-frames:v', '120',
                        '-c:v', 'libwebp', '-quality', str(q), os.path.join(SCENE_DIR, sub, 'f%03d.webp')], check=True)
    SCENE_N = min(len([f for f in os.listdir(os.path.join(SCENE_DIR, x)) if f.endswith('.webp')]) for x in ('d', 'm'))
    print('scene frames:', SCENE_N)

for lg in LANGS:
    print('built', build(lg))
missing = [k for k in KEYS if k not in counts]
print('keys used:', len(counts), '/', len(KEYS), '| not found in page:', missing)

# sitemap + robots + 404
sm = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
for lg in LANGS:
    sm.append('<url><loc>%s</loc>' % url(lg) + ''.join('<xhtml:link rel="alternate" hreflang="%s" href="%s"/>' % (h, url(k)) for k, h in (('en', 'en'), ('hi', 'hi'), ('ur', 'ur'))) + '<xhtml:link rel="alternate" hreflang="x-default" href="%s"/></url>' % url('en'))
DEMO = os.path.join(os.path.dirname(os.path.abspath(SRC)), 'demo.html')
if os.path.exists(DEMO):
    sm.append('<url><loc>%sdemo/</loc></url>' % SITE)
sm.append('</urlset>')
open(os.path.join(DIST, 'sitemap.xml'), 'w').write('\n'.join(sm) + '\n')
open(os.path.join(DIST, 'robots.txt'), 'w').write('User-agent: *\nAllow: /\n\nSitemap: %ssitemap.xml\n' % SITE)
shutil.copy(os.path.join(DIST, 'index.html'), os.path.join(DIST, '404.html'))
open(os.path.join(DIST, '.nojekyll'), 'w').write('')
# tasveer aur icon (build folder se)
for f in ('og.jpg', 'favicon.svg', 'apple-touch-icon.png'):
    shutil.copy(os.path.join(os.path.dirname(os.path.abspath(__file__)), f), os.path.join(DIST, f))
# cinematic film demo (ek hi page; bhasha page ke andar hi badalti hai)
if os.path.exists(DEMO):
    os.makedirs(os.path.join(DIST, 'demo'), exist_ok=True)
    out = os.path.join(DIST, 'demo', 'index.html')
    open(out, 'w', encoding='utf-8').write(open(DEMO, encoding='utf-8').read().replace('__SITE__', SITE))
    print('built', out)
print('done')
