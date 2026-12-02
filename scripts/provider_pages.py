"""Build readable source summaries from the same capture used by the browser."""
from collections import Counter
from html import escape
import json
from urllib.parse import urlencode

GUIDES = {
    'stripe': {
        'title': 'Stripe IP lists for API destinations and webhook senders',
        'intro': 'Stripe publishes separate address lists for API requests, webhook deliveries, and connections to its Files, Armada and Gator services. Choose the list that matches the traffic your integration handles.',
        'heading': 'Which list belongs in an integration review?',
        'example': 'For a server receiving Stripe events, choose Webhook senders. For an application calling api.stripe.com, choose API destinations. Range Ledger shows each bare IPv4 address as a /32 and preserves networks from the file-service list at their published prefix length. Verify webhook signatures on incoming events using Stripe’s endpoint signing secret.',
        'scope': 'Webhook senders',
        'links': [('Stripe domains and IP addresses','https://docs.stripe.com/ips'),('Stripe webhook signature verification','https://docs.stripe.com/webhooks/signature')],
    },
    'atlassian': {
        'title': 'Atlassian cloud IP ranges by perimeter and traffic direction',
        'intro': 'Atlassian’s public file labels networks by perimeter and direction. Range Ledger keeps those two labels together, including both directions when Atlassian lists a range for both.',
        'heading': 'Read the direction from Atlassian’s side',
        'example': 'For a commercial Atlassian app sending a webhook to your server, inspect commercial / egress. A connection from your network to an Atlassian app uses ingress from Atlassian’s perspective. The original file also carries product and region labels. Consult it for product-specific decisions. Atlassian recommends including the networks relevant to the app and direction across regions.',
        'scope': 'commercial / egress',
        'links': [('Atlassian cloud IP ranges and connection directions','https://support.atlassian.com/organization-administration/docs/ip-addresses-and-domains-for-atlassian-cloud-products/')],
    },
}


def publish_guides(stage, tool, reporting):
    base = 'https://coolcode.ca' + tool['url']
    index = stage / 'data/index.json'
    current = json.loads(index.read_text())['latest'] if index.is_file() else None
    snapshot = json.loads((stage / 'data/snapshots' / f'{current}.json').read_text()) if current else {}
    providers = json.loads((stage / 'config.json').read_text())['providers']
    urls = [base]
    for provider in providers:
        pid = provider['id']
        if pid not in GUIDES:
            continue
        guide = GUIDES[pid]
        source = snapshot.get('providers', {}).get(pid, {})
        rows = source.get('entries', [])
        scope_counts = Counter(scope for entry in rows for scope in entry[1].split(', '))
        url = base + f'providers/{pid}/'
        urls.append(url)
        dated = 'A dated capture is unavailable in this build.'
        if source.get('retrieved'):
            status = 'Fresh' if source['status'] == 'ok' else 'Stale'
            dated = f'{current} snapshot · {status}. Last successful collection {source["retrieved"]}. The file has {source["v4"]:,} unique IPv4 prefixes and {source["v6"]:,} IPv6 prefixes.'
            if source.get('published'):
                dated += ' Publisher timestamp ' + source['published'] + '.'
        elif current:
            dated = f'{current} snapshot · No successful capture for this provider.'
        def open_filter(scope):
            return '../../?' + escape(urlencode({'provider':pid,'scope':scope}),quote=True) + '#export-title'
        table = ''
        if scope_counts:
            items = ''.join(f'<tr><th scope="row"><a href="{open_filter(s)}">{escape(s)}</a></th><td>{n:,}</td></tr>' for s,n in sorted(scope_counts.items()))
            table = '<div class="table-wrap"><table><thead><tr><th scope="col">Published group</th><th scope="col">Unique prefixes in group</th></tr></thead><tbody>'+items+'</tbody></table></div><p>One prefix can appear in more than one group. Group counts can exceed the unique provider total when added together.</p>'
        sources = guide['links'] + [(link.rsplit('/',1)[-1] or 'Atlassian public range file',link) for link in provider['urls']]
        links = ''.join(f'<li><a href="{escape(link,quote=True)}">{escape(title)}</a></li>' for title,link in sources)
        destination = stage / 'providers' / pid
        destination.mkdir(parents=True,exist_ok=True)
        page = f'''<!doctype html>
<html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{guide['title']} · Range Ledger</title><meta name="description" content="{escape(guide['intro'],quote=True)}"><link rel="canonical" href="{url}"><link rel="stylesheet" href="../../style.css">{reporting}</head>
<body><header><a href="https://coolcode.ca/">CoolCode.ca</a><a href="../../">Range Ledger</a></header><main class="guide"><h1>{guide['title']}</h1><p class="lead">{guide['intro']}</p>
<section><h2>{guide['heading']}</h2><p>{guide['example']}</p><p><a href="{open_filter(guide['scope'])}">Open the {escape(guide['scope'])} list</a></p></section>
<section><h2>Saved source coverage</h2><p>{escape(dated)}</p>{table}</section><section><h2>Reading changes</h2><p>Choose two retained dates in Range Ledger to compare the same provider’s published prefixes. A changed scope on the same prefix counts as a label change. A stale or unavailable source leaves the comparison unconfirmed.</p><a href="../../#compare-snapshots">Compare two captures</a></section>
<section><h2>Publisher documentation and files</h2><ul>{links}</ul></section></main><footer><a href="../../">Back to Range Ledger</a></footer></body></html>\n'''
        (destination / 'index.html').write_text(page, encoding='utf-8')
    (stage / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url><loc>{escape(url)}</loc></url>\n' for url in urls)+'</urlset>\n',encoding='utf-8')
