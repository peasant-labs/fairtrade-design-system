// @ts-check
/* Brand geometry: the path data behind BrandMark (src/ui/BrandMark.jsx) and the wheat logo (the
   #logo symbol in src/sections-react/00-defs.jsx), as plain data. A plain module, free of React,
   so a renderer that draws its own SVG (the share card, drawn by satori for link previews) uses
   the same geometry as the components. Provenance and licensing of each mark are recorded in
   BrandMark.jsx. */

/* Simple Icons marks use a 0 0 24 24 viewBox and fill most of it. Strike's path is its official
   geometry byte-for-byte, but that geometry occupies only a 10x20 area of its source 32x32 canvas,
   which would render the bolt at roughly half its peers' optical weight. The viewBox below is a
   crop window centred on the glyph (5 units clearance each side, exact height fit) so the mark
   matches the others without altering a single path coordinate. Antigravity's is cropped the same way.
   The wheat logo is a separate brand glyph, not a provider mark: it is WHEAT_LOGO at the end.
   opencode's mark is provisional upstream (permissions in review). */
/** @type {Record<string, string>} */
export const BRAND_PATHS = {
  github: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.807 1.305 3.492.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.4 3-.405 1.02.005 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  claude:
    'm4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z',
  gemini:
    'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81',
  openai:
    'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z',
  opencode: 'M22 24H2V0h20zM17 4.8H7v14.4h10z',
  cursor:
    'M11.503.131 1.891 5.678a.84.84 0 0 0-.42.726v11.188c0 .3.162.575.42.724l9.609 5.55a1 1 0 0 0 .998 0l9.61-5.55a.84.84 0 0 0 .42-.724V6.404a.84.84 0 0 0-.42-.726L12.497.131a1.01 1.01 0 0 0-.996 0M2.657 6.338h18.55c.263 0 .43.287.297.515L12.23 22.918c-.062.107-.229.064-.229-.06V12.335a.59.59 0 0 0-.295-.51l-9.11-5.257c-.109-.063-.064-.23.061-.23',
  strike: 'M18.5 6L11 17.5h5.2L13.5 26 21 14.5h-5.2L18.5 6z',
  // Official Pi OAuth mark, unchanged geometry, MIT licensed:
  // https://github.com/earendil-works/pi/blob/da840b6216578c2a571d0374ac6a2091a83f9d91/packages/ai/src/auth/oauth/oauth-page.ts
  pi: 'M165.29 165.29 H517.36 V400 H400 V517.36 H282.65 V634.72 H165.29 Z M282.65 282.65 V400 H400 V282.65 Z M517.36 400 H634.72 V634.72 H517.36 Z',
  // https://github.com/simple-icons/simple-icons/blob/develop/icons/cline.svg (CC0)
  cline: 'm23.365 13.556-1.442-2.895V8.994c0-2.764-2.218-5.002-4.954-5.002h-2.464c.178-.367.276-.779.276-1.213A2.77 2.77 0 0 0 12.018 0a2.77 2.77 0 0 0-2.763 2.779c0 .434.098.846.276 1.213H7.067c-2.736 0-4.954 2.238-4.954 5.002v1.667L.64 13.549c-.149.29-.149.636 0 .927l1.472 2.855v1.667C2.113 21.762 4.33 24 7.067 24h9.902c2.736 0 4.954-2.238 4.954-5.002V17.33l1.44-2.865c.143-.286.143-.622.002-.91m-12.854 2.36a2.27 2.27 0 0 1-2.261 2.273 2.27 2.27 0 0 1-2.261-2.273v-4.042A2.27 2.27 0 0 1 8.249 9.6a2.267 2.267 0 0 1 2.262 2.274zm7.285 0a2.27 2.27 0 0 1-2.26 2.273 2.27 2.27 0 0 1-2.262-2.273v-4.042A2.267 2.267 0 0 1 15.535 9.6a2.267 2.267 0 0 1 2.261 2.274z',
  // https://github.com/glincker/thesvg/blob/main/public/icons/grok-xai/default.svg (MIT)
  grok: 'M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815',
  // Google's one-colour press icon (https://antigravity.google/press/), geometry as in
  // https://github.com/glincker/thesvg/blob/066b478145f2/public/icons/antigravity-google/mono.svg (MIT)
  antigravity: 'M175.277 181.636c9.913 7.435 24.783 2.479 11.152-11.152-40.893-39.654-32.218-148.702-83.025-148.702-50.806 0-42.132 109.048-83.025 148.702-14.87 14.87 1.24 18.587 11.153 11.152 38.415-26.022 35.936-71.872 71.872-71.872s33.458 45.85 71.873 71.872',
  // https://devicons.io/devicons/font/devin-icon.svg (Devin brand asset)
  devin: 'M38.3 201.7V77.6c0-5.5 3-10.5 7.7-13.3l107.5-62a15 15 0 0 1 15.3 0l107.5 62c4.7 2.8 7.6 7.8 7.6 13.3V141a62.4 62.4 0 0 0 92.4 53.3l55-31.7a15 15 0 0 1 15.2 0l107.5 62c4.7 2.8 7.7 7.9 7.7 13.3V362c0 5.5-3 10.5-7.7 13.3l-107.5 62a15 15 0 0 1-15.3 0L376.8 406a62.4 62.4 0 0 0-92.9 53.1v63.4c0 5.5-3 10.5-7.6 13.2l-107.5 62.1a15 15 0 0 1-15.3 0L46 535.7a15 15 0 0 1-7.7-13.3V398.3c0-5.5 3-10.5 7.7-13.3l107.5-62a15 15 0 0 1 15.3 0l55 31.8a62.4 62.4 0 0 0 92.3-54A66 66 0 0 0 285 246a62 62 0 0 0-61.2-.6l-55.2 32a15 15 0 0 1-15.3 0L45.9 214.9a15 15 0 0 1-7.6-13.2',
  // https://devicons.io/devicons/font/kiro-icon.svg (Kiro brand asset)
  kiro: 'M118.3 167c51.9-222.6 353.8-222.3 414.2-1.2 8.8 32.4 43 189.5-41.9 343.7-38.6 69.9-146 137.2-174.7 47-97.5 80.4-229.6 46-167.7-91.3l-8 3.6C51 501.4 43.6 438.6 61 406c11.2-21 18.2-33.4 23.4-47.4A273 273 0 0 0 99.1 296c6.8-46 7-90.2 19.2-129.2zm209.2.2a23 23 0 0 0-20.2 10.7c-5.4 8-8.3 20.6-8.3 36.5 0 17.6 3.8 47.3 28.5 47.3h.2c19 0 30.4-17.7 30.4-47.3 0-15.5-3.2-28.1-9.2-36.4a25 25 0 0 0-21.4-10.8m102 0a23 23 0 0 0-20.2 10.7c-5.4 8-8.3 20.6-8.3 36.5 0 17.6 3.8 47.3 28.5 47.3h.2c19 0 30.4-17.7 30.4-47.3 0-15.5-3.2-28.1-9.2-36.4a25 25 0 0 0-21.4-10.8',
}

/** @type {Record<string, string>} */
export const BRAND_VIEW_BOX = { strike: '6 6 20 20', antigravity: '9 9 189 189', pi: '0 0 800 800', devin: '0 0 600 600', kiro: '0 0 600 600' }

/* Pi's mark has a hole cut by its inner square, drawn with the even-odd fill rule */
export const BRAND_FILL_RULE = { pi: 'evenodd', grok: 'evenodd', kiro: 'evenodd' }

/* aliases so callers can pass the company OR the product name and still resolve a mark.
   codex has no Simple Icons mark of its own; it is an OpenAI product, so it falls back to
   the OpenAI blossom. Harness-specific brand identity lives in provider-policy.js. */
/** @type {Record<string, string>} */
export const BRAND_ALIAS = {
  anthropic: 'claude',
  'claude-code': 'claude',
  google: 'gemini',
  googlegemini: 'gemini',
  'gemini-cli': 'gemini',
  codex: 'openai',
  'codex-cli': 'openai',
  chatgpt: 'openai',
  gpt: 'openai',
}

/**
 * resolve any accepted name/alias to a canonical mark key, or null when unknown.
 * @param {string} name
 * @returns {('claude'|'gemini'|'openai'|'cursor'|'opencode'|'strike'|'pi'|'github'|'grok'|'antigravity'|'devin'|'cline'|'kiro')|null}
 */
export function resolveBrand(name) {
  if (!name) return null
  const key = String(name).toLowerCase().trim()
  const canonical = BRAND_ALIAS[key] || key
  return BRAND_PATHS[canonical] ? /** @type {NonNullable<ReturnType<typeof resolveBrand>>} */ (canonical) : null
}


/** The view box a mark is drawn in. @param {string} key a canonical mark key */
export function brandViewBox(key) {
  return BRAND_VIEW_BOX[key] ?? '0 0 24 24'
}

/* the wheat stalk every app draws as its logo: a stroke drawing in currentColor, square caps, two
   pairs of awns. The geometry is the app-icon family's (brand/app-icons.json), where the number of
   pairs tells one app's favicon from another's; inside an app the mark always has two.
   scripts/app-sidebar.test.mjs fails if the two sources drift. The stalk is drawn on an 18x22 grid;
   the view box squares it so a caller can size it with one number. */
export const WHEAT_LOGO = Object.freeze({
  viewBox: '-2 0 22 22',
  strokeWidth: 1.6,
  strokeLinecap: 'square',
  paths: Object.freeze(['M9 21V3', 'M9 7 5 4', 'M9 7l4-3', 'M9 11 5 8', 'M9 11l4-3']),
})
