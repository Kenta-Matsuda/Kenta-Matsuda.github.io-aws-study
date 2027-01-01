/** A live broadcast that must not stop. Format: docs/issues/architecture-dojo.md */
import { L, AZ_A, AZ_B } from './shared.js';

const LV_SPLIT = { slot: 'ttl', option: 'split' };
const LV_LONG = { slot: 'ttl', option: 'all-long' };
/** A playlist cached for a day never shows the next piece of video: the stream stands still. */
const LV_STALE = {
  slot: 'ttl',
  when: LV_LONG,
  pass: { watch: 0 },
  stop: 'stale',
  badge: L('古い再生リスト', 'Stale playlist'),
};
/** What stands in front of the origin only shows its effect when the cache settings themselves work. */
const LV_GUARD_SILENT = { slot: 'guard', when: { not: LV_SPLIT } };

export const scenario = {
  id: 'live-stream',
  genre: 'web',
  level: 'professional',
  exams: ['sap-c03', 'saa-c03'],
  title: L('大きな試合を途切れさせない生配信', 'A live stream of a big game that never cuts out'),
  brief: L(
    '国際大会の試合を、世界各地の視聴者へ生配信します。会場の映像を AWS Elemental MediaLive で変換し、AWS Elemental MediaPackage が端末に合わせた形式に整え、Amazon CloudFront が届けます。視聴者の端末は、数秒ごとに更新される再生リスト（マニフェスト）を読み、そこに書かれた映像の断片（セグメント）を順に取得します。設備の障害でも、キックオフ直後の急増でも止まらない構成を選んでください。',
    'You stream the games of an international tournament live to viewers around the world. AWS Elemental MediaLive encodes the video from the venue, AWS Elemental MediaPackage packages it for each kind of device, and Amazon CloudFront delivers it. A player reads a playlist (manifest) that changes every few seconds and then fetches the pieces of video (segments) listed in it. Choose a design that keeps going through an equipment failure and the rush right after kickoff.',
  ),
  source: {
    kind: 'case',
    site: L('AWS for M&E Blog（英語）', 'AWS for M&E Blog'),
    title: L('How TVNZ streamed the FIFA World Cup 2026™ at national scale on AWS', 'How TVNZ streamed the FIFA World Cup 2026™ at national scale on AWS'),
    url: L('https://aws.amazon.com/blogs/media/how-tvnz-streamed-the-fifa-world-cup-2026-at-national-scale-on-aws/', 'https://aws.amazon.com/blogs/media/how-tvnz-streamed-the-fifa-world-cup-2026-at-national-scale-on-aws/'),
    note: L(
      'ニュージーランドの放送局 TVNZ が、2 つのパイプラインで変換し、再生リストと断片のキャッシュ時間を分け、Origin Shield で配信元を守った構成を参考にしました。視聴者が世界各地にいる設定、障害、数値は当サイトの創作で、この事例で起きたことではありません。',
      'TVNZ, the New Zealand broadcaster, encodes in two pipelines, uses different cache times for playlists and segments, and protects its origin with Origin Shield. The worldwide audience, the outage and the numbers are ours and did not happen in this case.',
    ),
  },
  layers: 5,
  zones: [
    { id: 'az-a', kind: 'az', ...AZ_A, layers: [4, 4], lanes: [0, 0] },
    { id: 'az-b', kind: 'az', ...AZ_B, layers: [4, 4], lanes: [2, 2] },
  ],
  nodes: [
    { id: 'viewers', layer: 0, lane: 1, glyph: 'users', label: L('世界各地の視聴者', 'Viewers around the world'), short: L('視聴者', 'Viewers') },
    { id: 'cdn', layer: 1, lane: 1, slot: 'ttl', unit: 'c' },
    { id: 'guard-node', layer: 2, lane: 1, slot: 'guard', unit: 'g' },
    { id: 'pack', layer: 3, lane: 1, glyph: 'storage', label: L('AWS Elemental MediaPackage（配信元）', 'AWS Elemental MediaPackage (origin)'), short: L('配信元\nMediaPackage', 'Origin:\nMediaPackage') },
    { id: 'enc-a', layer: 4, lane: 0, slot: 'encode', unit: 'a', zone: 'az-a' },
    { id: 'venue', layer: 4, lane: 1, glyph: 'onprem', label: L('会場の映像', 'Video from the venue'), short: L('会場の映像', 'Venue') },
    { id: 'enc-b', layer: 4, lane: 2, slot: 'encode', unit: 'b', zone: 'az-b' },
  ],
  links: [
    { from: 'venue', to: 'enc-a', style: 'aux' },
    { from: 'venue', to: 'enc-b', style: 'aux', when: { slot: 'encode', option: 'standard' } },
  ],
  slots: [
    {
      id: 'encode',
      label: L('映像の変換', 'Encoding'),
      ask: L('MediaLive のチャンネルを、どう構成しますか？', 'How do you set up the MediaLive channel?'),
      options: [
        {
          id: 'single',
          name: L('単一パイプラインのチャンネル 1 本', 'One single-pipeline channel'),
          short: L('パイプ\nライン 1 本', 'One\npipeline'),
          desc: L('1 つのパイプラインが映像を変換し、MediaPackage へ送ります。', 'One pipeline encodes the video and sends it to MediaPackage.'),
          glyph: 'stream',
          attrs: { managed: true, cost: 1, ops: 1 },
          units: { a: 'active' },
        },
        {
          id: 'standard',
          name: L('標準チャンネル 1 本（パイプライン 2 つ）', 'One standard channel (two pipelines)'),
          short: L('標準\nチャンネル', 'Standard\nchannel'),
          unitShort: { a: L('パイプ\nライン 1', 'Pipeline 1'), b: L('パイプ\nライン 2', 'Pipeline 2') },
          desc: L('別々の AZ にある 2 つのパイプラインが同じ映像を変換し、それぞれ MediaPackage へ送ります。', 'Two pipelines in different AZs encode the same video, and each sends it to MediaPackage.'),
          glyph: 'stream',
          attrs: { multiAz: true, autoFailover: true, managed: true, cost: 2, ops: 0 },
          units: { a: 'active', b: 'active' },
        },
        {
          id: 'cold-spare',
          name: L('単一パイプラインのチャンネル 2 本（1 本は停止しておく）', 'Two single-pipeline channels (one kept stopped)'),
          short: L('予備の\nチャンネル', 'Spare\nchannel'),
          unitShort: { a: L('使用中の\nチャンネル', 'Channel\nin use'), b: L('停止中の\n予備', 'Stopped\nspare') },
          desc: L('別の AZ に予備のチャンネルを作り、止めておきます。異常に気づいた担当者が予備を開始します。', 'A spare channel is created in another AZ and kept stopped. An operator who notices a problem starts it.'),
          glyph: 'stream',
          attrs: { multiAz: true, autoFailover: false, managed: true, cost: 1, ops: 2 },
          units: { a: 'active', b: 'standby' },
        },
      ],
    },
    {
      id: 'ttl',
      label: L('CDN のキャッシュ時間', 'CDN cache time'),
      ask: L('CloudFront は、再生リストと断片をどれだけキャッシュしますか？', 'How long does CloudFront cache playlists and segments?'),
      options: [
        {
          id: 'split',
          name: L('再生リストは数秒、断片は 1 日', 'Playlists for a few seconds, segments for a day'),
          short: L('リスト数秒\n断片 1 日', 'List: secs\nSegm.: day'),
          desc: L('ファイルの種類ごとにキャッシュビヘイビアを分け、別々の時間を設定します。', 'Each kind of file has its own cache behavior with its own time.'),
          glyph: 'edge',
          attrs: { edgeCache: true, cost: 0, ops: 1 },
          units: { c: 'active' },
        },
        {
          id: 'all-long',
          name: L('再生リストも断片も 1 日', 'Playlists and segments for a day'),
          short: L('どちらも\n1 日', 'Both for\na day'),
          desc: L('すべてのファイルを同じキャッシュビヘイビアで扱い、1 日キャッシュします。', 'All files share one cache behavior and are cached for a day.'),
          glyph: 'edge',
          attrs: { edgeCache: true, cost: 0, ops: 0 },
          units: { c: 'active' },
        },
        {
          id: 'no-cache',
          name: L('再生リストも断片もキャッシュしない', 'Cache neither playlists nor segments'),
          short: L('キャッシュ\nしない', 'No\ncaching'),
          desc: L('キャッシュを無効にし、要求のたびに配信元から取得します。', 'Caching is disabled, and every request is fetched from the origin.'),
          glyph: 'edge',
          attrs: { edgeCache: false, cost: 3, ops: 0 },
          units: { c: 'active' },
        },
      ],
    },
    {
      id: 'guard',
      label: L('CDN と配信元の間', 'Between CDN and origin'),
      ask: L('CloudFront から配信元への取得を、どう構成しますか？', 'How does CloudFront fetch from the origin?'),
      options: [
        {
          id: 'plain',
          name: L('既定のまま、配信元から取得する', 'Fetch from the origin with the default setup'),
          short: L('既定のまま', 'Default'),
          desc: L('各地のリージョン別エッジキャッシュが、それぞれ配信元へ取りに行きます。', 'Each regional edge cache around the world fetches from the origin.'),
          glyph: 'none',
          attrs: { cost: 0, ops: 0 },
          units: { g: 'bypass' },
        },
        {
          id: 'origin-group',
          name: L('予備の配信元を作り、オリジンフェイルオーバーを設定する', 'Add a second origin and set up origin failover'),
          short: L('オリジン\n切り替え', 'Origin\nfailover'),
          desc: L('MediaPackage をもう 1 つ用意し、2 つをオリジングループにまとめます。', 'A second MediaPackage origin is added, and the two form an origin group.'),
          glyph: 'hub',
          attrs: { cost: 2, ops: 1 },
          units: { g: 'active' },
        },
        {
          id: 'shield',
          name: L('CloudFront Origin Shield を有効にする', 'Enable CloudFront Origin Shield'),
          short: L('Origin\nShield', 'Origin\nShield'),
          desc: L('各地のリージョン別エッジキャッシュと配信元の間に、キャッシュの層を 1 つ加えます。', 'One more cache layer sits between the regional edge caches and the origin.'),
          glyph: 'cache',
          attrs: { cost: 1, ops: 0 },
          units: { g: 'active' },
        },
      ],
    },
  ],
  flows: [
    { id: 'watch', kind: 'request', label: L('映像の視聴', 'Video playback'), path: ['viewers', 'ttl', 'guard', 'pack', 'encode'] },
  ],
  baseline: {
    rules: [LV_STALE],
  },
  requirements: [
    {
      id: 'no-gap',
      pillar: 'reliability',
      text: L('1 つの AZ が停止しても、映像を途切れさせない', 'The picture does not cut out when one AZ goes down'),
      check: { event: 'az-down', flow: 'watch', min: 0.99, step: 'overall' },
      pass: L('AZ-a が停止しても、映像は途切れませんでした。', 'The picture kept going while AZ-a was down.'),
      fail: L('AZ-a の停止中、映像を届けられない時間がありました。', 'There was a time during the AZ-a outage when no live picture was delivered.'),
    },
    {
      id: 'kickoff',
      pillar: 'performance',
      text: L('視聴者が一気に 20 倍になっても、配信元への要求を抑えながら、全員に映像を届ける', 'Everyone gets the picture when the audience suddenly grows twenty-fold, while requests to the origin are kept low'),
      check: { event: 'kickoff', flow: 'watch', min: 0.95, step: 'overall' },
      pass: L('配信元への要求を抑えたまま、20 倍の視聴者に映像を届けました。', 'Twenty times the audience got the picture, and few requests reached the origin.'),
      fail: L('キックオフ直後に、映像が届かない視聴者が出ました。', 'Some viewers did not get the picture right after kickoff.'),
    },
    {
      id: 'live-edge',
      pillar: 'performance',
      text: L('いま起きているプレーを見せ続ける', 'Keep showing what is happening on the field now'),
      check: { event: 'kickoff', when: { not: LV_LONG }, blame: 'ttl' },
      pass: L('端末は新しい再生リストを受け取り、最新の映像に進めました。', 'Players received fresh playlists and moved on to the latest video.'),
      fail: L('端末が古い再生リストを受け取り続け、最新の映像に進めませんでした。', 'Players kept receiving an old playlist and could not move on to the latest video.'),
    },
    {
      id: 'cost',
      pillar: 'cost',
      text: L('コスト指数を 3 以下に抑える（配信元との通信や予備を増やしすぎない）', 'Keep the cost index at 3 or below (do not pile up origin traffic or spares)'),
      check: { metric: 'cost', max: 3 },
      pass: L('必要なところだけを二重にし、コスト指数を目安の範囲に収めました。', 'Only what needs it is doubled, and the cost index stays within the target.'),
      fail: L('コスト指数が目安を超えました。配信元から何度も取り直していないか、効き目のない予備がないかを見直します。', 'The cost index is over the target. Check for repeated fetches from the origin and for spares that do not help.'),
    },
  ],
  events: [
    {
      id: 'az-down',
      icon: 'outage',
      title: L('試合中に AZ-a で障害が発生', 'Outage in AZ-a during the game'),
      desc: L('前半の途中で、AZ-a の設備が使えなくなりました。', 'In the middle of the first half, everything in AZ-a became unavailable.'),
      zoneDown: ['az-a'],
      rules: [
        {
          slot: 'encode',
          when: { option: 'single' },
          verdict: 'bad',
          pass: { watch: 0 },
          why: L(
            'パイプラインが 1 つだけのチャンネルでは、それが止まると出力も止まります。MediaPackage に新しい映像が届かず、後ろの設備が動いていても見せるものがありません。',
            'In a channel with a single pipeline, output stops when that pipeline stops. MediaPackage receives no new video, so there is nothing to show even though everything behind it works.',
          ),
        },
        {
          slot: 'encode',
          when: { option: 'cold-spare' },
          verdict: 'bad',
          impact: { pass: { watch: 0 }, badge: { b: L('担当者が開始', 'Being started') } },
          settled: { units: { b: 'promoted' } },
          why: L(
            '予備のチャンネルは止めてあったので、担当者が異常に気づいて開始するまで、映像は途切れました。録画なら待てますが、生配信で失った時間は取り戻せません。切り替え先は、先に動かしておく必要があります。',
            'The spare channel was stopped, so the picture was gone until an operator noticed and started it. A recording can wait, but lost minutes of a live stream do not come back. The other side has to be running already.',
          ),
        },
        {
          slot: 'encode',
          verdict: 'good',
          badge: { b: L('こちらを使用', 'Now in use') },
          why: L(
            '標準チャンネルでは、別々の AZ の 2 つのパイプラインが同じ映像を同時に出力しています。MediaPackage は両方を受け取り、使っていた側の映像が届かなくなると、もう一方へ自動で切り替えました。人の操作は要りません。',
            'In a standard channel, two pipelines in different AZs output the same video at the same time. MediaPackage receives both and switched to the other by itself when the one in use stopped arriving. Nobody had to do anything.',
          ),
        },
        {
          ...LV_STALE,
          verdict: 'bad',
          why: L(
            'AZ の障害とは関係なく、CloudFront が古い再生リストを返し続けているため、映像は進まないままです。',
            'AZ outage or not, CloudFront keeps returning an old playlist, so the picture stands still.',
          ),
        },
      ],
    },
    {
      id: 'kickoff',
      icon: 'surge',
      title: L('キックオフ：視聴者が 20 倍に', 'Kickoff: twenty times the viewers'),
      desc: L('試合開始の前後数分で、世界各地の視聴者が一斉に再生を始めました。', 'Within a few minutes of kickoff, viewers all over the world press play at once.'),
      load: { watch: 20 },
      rules: [
        {
          ...LV_STALE,
          verdict: 'bad',
          why: L(
            '生配信の再生リストは、新しい断片が増えるたびに書き換わります。1 日キャッシュすると、CloudFront は最初に取った再生リストを返し続け、端末は次の断片があることを知れません。中身が変わらない断片は長く、変わり続ける再生リストは短くします。',
            'A live playlist is rewritten each time a new segment is added. Cached for a day, the first copy is returned again and again, and players never learn about the next segment. Cache segments, which do not change, for long, and playlists, which keep changing, briefly.',
          ),
        },
        {
          slot: 'ttl',
          at: 'guard',
          when: { option: 'no-cache' },
          verdict: 'bad',
          pass: { watch: 0.3 },
          stop: 'throttle',
          nodes: { pack: 'overload' },
          why: L(
            '映像はいつも最新ですが、視聴者が増えた分だけ、配信元への要求も増えました。同じ断片を全員が欲しがる生配信こそ、キャッシュが最も効く場面です。断片は作られた後に変わらないので、長くキャッシュしても古くなりません。',
            'The picture is always fresh, but requests to the origin grew with the audience. A live stream, where everyone wants the same segment, is where a cache helps most. A segment does not change after it is made, so caching it for long never makes it stale.',
          ),
        },
        {
          slot: 'ttl',
          verdict: 'good',
          badge: L('断片をエッジから返す', 'Segments from the edge'),
          why: L(
            '変わり続ける再生リストは数秒だけ、変わらない断片は長くキャッシュしました。端末は最新の映像に進め、通信量の大部分を占める断片は、ほとんどがエッジから返ります。',
            'Playlists, which keep changing, are cached for seconds, and segments, which do not, for long. Players keep up with the latest video, while most segments, the bulk of the data, come from the edge.',
          ),
        },
        LV_GUARD_SILENT,
        {
          slot: 'guard',
          when: { option: 'plain' },
          verdict: 'bad',
          pass: { watch: 0.75 },
          stop: 'throttle',
          nodes: { pack: 'overload' },
          why: L(
            '視聴者が世界各地にいると、各地のリージョン別エッジキャッシュが、同じ断片をそれぞれ配信元へ取りに行きます。新しい断片ができるたびにこれが重なります。MediaPackage が 1 秒間に受けられる要求の数には上限があり、そこに達して、映像が止まる視聴者が出ました。',
            'With viewers around the world, each regional edge cache fetches the same segment from the origin. This added up with every new segment. MediaPackage can take only so many requests per second, and once that limit was reached, some viewers saw the picture stop.',
          ),
        },
        {
          slot: 'guard',
          when: { option: 'origin-group' },
          verdict: 'bad',
          pass: { watch: 0.75 },
          stop: 'throttle',
          nodes: { pack: 'overload' },
          why: L(
            'オリジンフェイルオーバーは、1 つ目の配信元がエラーを返したときなどに、2 つ目へ送り直す仕組みです。2 つの配信元で負荷を分け合う機能ではなく、各地から重複して届く要求も減りません。',
            'Origin failover sends a request to the second origin when the first returns an error or cannot be reached. It is not a way to share the load between two origins, and it does not remove the duplicate requests from around the world.',
          ),
        },
        {
          slot: 'guard',
          verdict: 'good',
          badge: L('要求をまとめる', 'Requests merged'),
          why: L(
            '各地のリージョン別エッジキャッシュからの要求は、すべて Origin Shield を通ります。キャッシュにない同じ断片への要求はそこでまとめられ、配信元に届くのは最小で 1 回になります。',
            'Requests from all regional edge caches pass through Origin Shield. Requests for the same uncached segment are consolidated there, so as few as one reaches the origin.',
          ),
        },
      ],
    },
  ],
  solution: { encode: 'standard', ttl: 'split', guard: 'shield' },
  traps: [
    { pick: { encode: 'single' }, fails: 'no-gap' },
    { pick: { encode: 'cold-spare' }, fails: 'no-gap' },
    { pick: { ttl: 'all-long' }, fails: 'live-edge' },
    { pick: { ttl: 'no-cache' }, fails: 'kickoff' },
    { pick: { guard: 'plain' }, fails: 'kickoff' },
    { pick: { guard: 'origin-group' }, fails: 'kickoff' },
  ],
  learnMore: [
    {
      title: L('CloudFront と AWS Media Services で動画ストリーミングビデオを配信する', 'Deliver video streaming with CloudFront and AWS Media Services'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/live-streaming.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/live-streaming.html'),
    },
    {
      title: L('Amazon CloudFront Origin Shield の使用', 'Use Amazon CloudFront Origin Shield'),
      url: L('https://docs.aws.amazon.com/ja_jp/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html', 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html'),
    },
    {
      title: L('パイプラインの冗長性を実装する', 'Implementing pipeline redundancy'),
      url: L('https://docs.aws.amazon.com/ja_jp/medialive/latest/ug/plan-redundancy-mode.html', 'https://docs.aws.amazon.com/medialive/latest/ug/plan-redundancy-mode.html'),
    },
  ],
};
