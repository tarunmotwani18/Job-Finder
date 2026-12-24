/**
 * @OnlyCurrentDoc
 * JOB FINDER, version 13. Built with Claude. Works only inside this one Google Sheet.
 * Reads open jobs from company job systems, Arbeitnow and the "From emails" tab, filters and scores them,
 * and keeps the "New jobs" tab sorted. For every day: "New today". It never changes your own applications tab.
 * Change cities and limits in the "Settings" tab, not in this code.
 */

/* ========== What counts as your kind of job ========== */
// Core titles always pass. "Also" titles pass only if the job is junior, asks for up to 2 years, or matches 3 of your skills.
const CORE = /\b(data|business|operations?|ops|automation|ai|bi|reporting|pricing|analytics|analyst|insights?|process|crm|revops|commercial|controlling|controller|strategy|found(?:er(?:'?s'?)?|ing) associate|people|hr|hris|workflow|enablement|business systems|gtm)\b/i;
const ALSO = /\b(product|marketing|growth|founder'?s'? office|entrepreneur in residence|expansion|market manager|user acquisition|strategist|generalist|projects?|venture|ceo office|chief of staff|low[- ]?code|program(me)?|planner|planning|trainee|graduate|implementation|account manager|brand|category|merchandis\w*|e-?commerce|supply chain|logistics|procurement|buyer|buying|consultant|customer success|solutions?|systems specialist|asset|quality|risk|payments?|media|partnerships?|onboarding|coordinator|assistant)\b/i;
const TITLE_NO = /\b(principal|staff|head|director|vp|vice president|chief|teamlead|teamleit\w*|leiter\w*|entwickler\w*|architekt\w*|architect|scientist|devops|counsel|account executive|working student|werkstudent\w*|ausbildung|duales|phd|professor|design|designer|\w*gestalter|security|nurse|talent acquisition|talent partner|recruit\w*|group (product )?manager|group (product )?lead)\b|\blead\b(?! gen)|\b(software|front[- ]?end|back[- ]?end|full[- ]?stack|mobile|ios|android|cloud|site reliability|platform|network|hardware|qa|test|machine learning|ml|data|analytics|ai|mechanical|electrical|systems?|support|sales|solutions?)\s+(engineer\w*|developer\w*)/i;
// Engineer and developer jobs pass only if they are about automation or operations
const ENGINEER = /\b(engineer\w*|developer\w*)\b/i, ENGINEER_OK = /\b(low[- ]?code|automation|operations?|ops|gtm|people|process|workflow|business|crm|revops)\b/i;
// Titles that turned out to fit you get more points, titles that usually didn't get fewer
const FIT = /\b(found(?:er(?:'?s'?)?|ing) associate|pricing|merchandis\w*|(business|data|marketing|commercial|operations|product|growth|reporting|e-?commerce|retail) analyst|analytics|insights?|automation|revops|revenue operations|strategy (&|and) operations|business operations|ceo office|special projects|trade marketing|low[- ]?code)\b/i;
const LESS = /\b(sales|business development|sdr|bdr|account manager|customer success|gtm|partnerships?|influencer|social media|paid social|fp&a|financ\w*|accounting|credit|controll\w*|trainer|training|enablement|product (owner|manager|builder)|onboarding|crm|data science|executive assistant)\b/i;
// Never shown: HR and office administration, and internships only for students who need a compulsory one
const NEVER = /\b(people (ops|operations)|hr (generalist|manager|admin\w*|business partner|operations)|workplace (and|&|manager|operations|coordinator)|office (manager|assistant|coordinator)|payroll|personalreferent\w*|pflichtpraktik\w*|(mandatory|compulsory) internship)\b/i;
const SENIOR = /\b(senior|sr)\b/i;
const JUNIOR = /\b(junior|jr|associate|entry[- ]level|graduate|new grad|trainee|early career|berufseinsteiger\w*)\b/i;
const INTERN = /\b(intern|internship|praktikum|praktikant\w*)\b/i;

// Your real skills. The number is how much each one counts; the rare ones count double.
const SKILLS = [
  ['Make', 2, /\bmake\.com\b|\bintegromat\b/i, /(?:n8n|zapier|workato|low-code|no-code|automation)[^.\n]{0,60}\bMake\b|\bMake\b[^.\n]{0,30}(?:n8n|zapier|workato)|\((?:e\.g\.,? ?)?Make\b|\bMake\)/],
  ['Apps Script', 2, /apps? script/i], ['Personio', 2, /\bpersonio\b/i], ['Looker Studio', 2, /looker studio|data studio/i], ['Claude and AI tools', 2, /\bclaude\b|ai coding|\bai (tools|agents|assistants)\b|\bllms?\b/i],
  ['HR data', 2, /people analytics|hr analytics|hr data|\bhris\b|people data/i], ['workflow automation', 1, /workflow automation|process automation|automat(e|ing) (workflows|processes|manual)|\bn8n\b|\bzapier\b/i], ['Python', 1, /\bpython\b/i],
  ['Google Sheets', 1, /google sheets|g-?suite|google workspace/i], ['Excel', 1, /\bexcel\b/i], ['Tableau', 1, /\btableau\b/i], ['Power BI (basics)', 1, /power ?bi/i], ['HubSpot', 1, /\bhubspot\b/i], ['SQL (basics)', 1, /\bsql\b/i],
  ['APIs', 1, /\bapis?\b/i], ['data quality', 1, /data quality|data validation|reconcil\w+|data governance/i], ['dashboards', 1, /\bdashboards?\b/i], ['campaign data', 1, /dv360|cm360|google ads|programmatic|paid media/i]
];

/* ========== Tabs ========== */
const JOBS = 'New jobs', COMPANIES = 'Companies', SKIPPED = 'Skipped jobs', SETTINGS_TAB = 'Settings', EMAILS = 'From emails', MANUAL = 'Also applied', TODAY = 'New today';
const JOB_HEAD = ['Priority', 'Points', 'Company', 'Title', 'Location', 'Status', 'Your skills in the ad', 'German', 'Years asked', 'Applied before', 'Check first', 'Posted', 'Found on', 'My notes', 'Link', 'Source'];
// The tab for every day: only what you need to decide. The status can be set here or in "New jobs", both stay the same
const TODAY_HEAD = ['Priority', 'Points', 'Company', 'Title', 'Location', 'Status', 'Why it fits', 'Watch out', 'Posted', 'Found on', 'Link'];
const EMAIL_HEAD = ['Date', 'Company', 'Title', 'City', 'Link', 'From'], MANUAL_HEAD = ['Company', 'Role'];
const COMPANY_HEAD = ['Link to any job of the company', 'Job system', 'Result', 'Last check'];
const SKIP_HEAD = ['Date', 'Company', 'Title', 'Reason', 'Link'];
const SET_HEAD = ['Setting', 'Your value', 'What it does'];
const SET_ROWS = [
  ['Cities', 'Berlin, Hamburg, Munich, Düsseldorf, Frankfurt, Cologne', 'The first city gets the most points. Separate them with commas'],
  ['Remote jobs in Germany', 'yes', 'yes or no'],
  ['Internships', 'yes', 'yes or no'],
  ['Most years of experience', 4, 'Jobs that ask for more are skipped'],
  ['Applications per company', 2, 'You get a red warning once you reach this number'],
  ['Oldest Arbeitnow job in days', 30, 'Jobs from companies\' own lists have no age limit, because they are still open'],
  ['List what the title filter removes', 'no', 'Set to yes for a few days to check whether good jobs get lost']
];
const ZONE = 'Europe/Berlin';                                                // one clock for the sheet, the dates and the morning run
const STATUSES = ['New', 'Interested', 'Applied', 'Not for me', 'Closed'];
const APPLIED = 'You already applied';
const ABROAD = /\b(amsterdam|rotterdam|london|manchester|dublin|paris|lyon|madrid|barcelona|lisbon|porto|milan|rome|vienna|wien|zurich|zürich|geneva|brussels|warsaw|krakow|prague|budapest|bucharest|sofia|athens|stockholm|copenhagen|oslo|helsinki|new york|united kingdom|uk|usa|netherlands|france|spain|portugal|italy|austria|switzerland|poland|ireland)\b/i;
const RANK = { 'Look first': 0, 'Worth a look': 1, 'Stretch': 2 };

// Company links from the reviews. If one doesn't work, the Companies tab says so.
const GONE = /(hometogo|customlytics|countx|gitti|edel-optics|mondu)\.jobs\.personio|workable\.com\/(vivid-money|plana)\b/i;   // these pages no longer exist
const COMPANY_LINKS = ('jobs.ashbyhq.com/kombo jobs.ashbyhq.com/n8n jobs.ashbyhq.com/telli jobs.ashbyhq.com/parloa jobs.ashbyhq.com/zenjob jobs.ashbyhq.com/coachhub%20careers jobs.ashbyhq.com/qdrant.tech jobs.ashbyhq.com/almedia ' +
  'jobs.ashbyhq.com/taktile jobs.ashbyhq.com/cosuno jobs.ashbyhq.com/clickhouse jobs.ashbyhq.com/reonic jobs.ashbyhq.com/taxfix.com jobs.ashbyhq.com/upvest jobs.ashbyhq.com/pliant jobs.ashbyhq.com/moss jobs.ashbyhq.com/finmid.com ' +
  'jobs.ashbyhq.com/bunch jobs.ashbyhq.com/billie jobs.ashbyhq.com/babbel jobs.ashbyhq.com/forto jobs.ashbyhq.com/Ostrom jobs.ashbyhq.com/enpal apply.workable.com/joinbeam rebuy.recruitee.com heydata.teamtailor.com ' +
  'mercanis.jobs.personio.com clark.jobs.personio.de cloover.jobs.personio.com 1komma5grad.jobs.personio.de job-boards.greenhouse.io/superchat job-boards.greenhouse.io/projectaservicesgmbhcokg ' +
  'job-boards.greenhouse.io/n26 job-boards.greenhouse.io/traderepublicbank job-boards.greenhouse.io/sumup job-boards.eu.greenhouse.io/raisin job-boards.eu.greenhouse.io/tripledotstudios job-boards.greenhouse.io/moonfare ' +
  'job-boards.greenhouse.io/solarisbank job-boards.greenhouse.io/hellofresh job-boards.eu.greenhouse.io/omiocorp job-boards.greenhouse.io/vinteden job-boards.greenhouse.io/soundcloud71 job-boards.greenhouse.io/contentful ' +
  'job-boards.greenhouse.io/adjustjobs jobs.eu.lever.co/unzer jobs.eu.lever.co/lovehoneygroup zalando.wd3.myworkdayjobs.com/ZalandoSiteWD ' +
  // Added on 23 December 2026
  'jobs.ashbyhq.com/yepoda jobs.ashbyhq.com/peec jobs.ashbyhq.com/voize jobs.ashbyhq.com/melotech jobs.ashbyhq.com/almetra jobs.ashbyhq.com/andercore jobs.ashbyhq.com/augustus jobs.ashbyhq.com/netbird ' +
  'jobs.ashbyhq.com/knowunity jobs.ashbyhq.com/koro jobs.ashbyhq.com/heyjobs jobs.ashbyhq.com/integral-de jobs.ashbyhq.com/trawa jobs.ashbyhq.com/langdock jobs.ashbyhq.com/rematiq-gmbh jobs.ashbyhq.com/pleo ' +
  'jobs.ashbyhq.com/qonto jobs.ashbyhq.com/tourlane jobs.ashbyhq.com/perk jobs.ashbyhq.com/doctolib jobs.ashbyhq.com/camunda jobs.ashbyhq.com/deepl jobs.ashbyhq.com/dataguard jobs.ashbyhq.com/jimdo.com ' +
  'jobs.ashbyhq.com/statista jobs.ashbyhq.com/adjoe jobs.ashbyhq.com/aviv jobs.ashbyhq.com/hipeople-official jobs.ashbyhq.com/ceezer jobs.ashbyhq.com/gigs jobs.ashbyhq.com/cargo-one jobs.ashbyhq.com/holidu ' +
  'jobs.ashbyhq.com/tonies jobs.ashbyhq.com/hawk job-boards.greenhouse.io/teampicnic job-boards.greenhouse.io/talonone job-boards.greenhouse.io/caronsale job-boards.greenhouse.io/grover ' +
  'job-boards.greenhouse.io/smavagmbh job-boards.greenhouse.io/trivago job-boards.greenhouse.io/finnapp job-boards.greenhouse.io/flix job-boards.greenhouse.io/freenow job-boards.greenhouse.io/scout24 ' +
  'job-boards.greenhouse.io/vay job-boards.greenhouse.io/wunderflats job-boards.greenhouse.io/wooga job-boards.greenhouse.io/bitpanda job-boards.greenhouse.io/commercetools job-boards.greenhouse.io/idnow ' +
  'job-boards.greenhouse.io/adahealth job-boards.greenhouse.io/refurbed job-boards.greenhouse.io/appinio job-boards.greenhouse.io/gostudent job-boards.greenhouse.io/celonis job-boards.greenhouse.io/numagroupgmbh ' +
  'adsquare.jobs.personio.com lanch.jobs.personio.com homaris.jobs.personio.com holidaypirates.jobs.personio.com purish.jobs.personio.com tink-gmbh.jobs.personio.com ' +
  'westwing.jobs.personio.com banxware.jobs.personio.com 7learnings.jobs.personio.com pinkinternetgmbh.teamtailor.com candisgmbh-1732193829.teamtailor.com ' +
  'bonial.recruitee.com distribusion.recruitee.com idealocareer.recruitee.com apply.workable.com/1global apply.workable.com/workmotion jobs.lever.co/ppro ' +
  'jobs.eu.lever.co/innogames misterspex.wd103.myworkdayjobs.com/Mister_Spex_Careers ' +
  // Added on 24 December 2026: fashion and lifestyle brands and companies with open jobs in Berlin, job systems mixed
  'aeyde.jobs.personio.com job-boards.greenhouse.io/braineffectjobs jobs.ashbyhq.com/sunday-natural holy.jobs.personio.com apply.workable.com/tink closed.jobs.personio.com job-boards.greenhouse.io/thequalitygroupgmbh2 ' +
  'jobs.ashbyhq.com/backmarket armedangels.jobs.personio.com job-boards.greenhouse.io/airup jobs.lever.co/emma-sleep merz-b-schwanen.jobs.personio.com jobs.ashbyhq.com/salonkee everdrop.recruitee.com ' +
  'm-asam-gmbh.jobs.personio.com job-boards.greenhouse.io/berlinbrands junglueck.jobs.personio.com apply.workable.com/mondu jobs.ashbyhq.com/bettermile innonature-gmbh.jobs.personio.com job-boards.greenhouse.io/spryker ' +
  'snocks.jobs.personio.com jobs.ashbyhq.com/reteam purelei-gmbh.jobs.personio.com job-boards.eu.greenhouse.io/unframe horizn-studios.jobs.personio.com jobs.ashbyhq.com/rohlik job-boards.greenhouse.io/unybrands ' +
  'varm.teamtailor.com travelite.jobs.personio.com apply.workable.com/heavenhr moebel-de.jobs.personio.com job-boards.greenhouse.io/helsing jobs.ashbyhq.com/rootglobal jobs.lever.co/rws contorion.jobs.personio.com ' +
  'jobs.ashbyhq.com/personio job-boards.greenhouse.io/bitmovin jobs.ashbyhq.com/yazio airmo.jobs.personio.com vlyfoods.recruitee.com apply.workable.com/fioneer job-boards.greenhouse.io/blacklane ' +
  'arvana.jobs.personio.com luxexperience.wd103.myworkdayjobs.com/LuxExperience_Careers jobs.ashbyhq.com/zauber autohaus-royal.jobs.personio.com job-boards.greenhouse.io/bluefishai autonomous-teaming.jobs.personio.com ' +
  'jobs.ashbyhq.com/jellyfishcareers avow.jobs.personio.com job-boards.greenhouse.io/vercel azeti.jobs.personio.de apply.workable.com/betterhomes jobs.ashbyhq.com/alephalpha bitcap.jobs.personio.com ' +
  'job-boards.greenhouse.io/via jobs.lever.co/vestiairecollective bliq.jobs.personio.com job-boards.greenhouse.io/relocity bridgemaker-gmbh.jobs.personio.com jobs.ashbyhq.com/amboss capmo.jobs.personio.de ' +
  'job-boards.greenhouse.io/zetaglobal climate.jobs.personio.de jobs.ashbyhq.com/payrails apply.workable.com/bhg-hospitalitygmbh lillydoo.recruitee.com contentpass.jobs.personio.com ' +
  'job-boards.greenhouse.io/audibenehearcom data4life.jobs.personio.com jobs.ashbyhq.com/galvany dataciders.jobs.personio.de job-boards.greenhouse.io/autoscout24 dida.jobs.personio.de jobs.ashbyhq.com/sensmore ' +
  'apply.workable.com/resident-advisor job-boards.eu.greenhouse.io/avimedical eberleinkunz.jobs.personio.com jobs.lever.co/cirquedusoleil empit.jobs.personio.com jobs.ashbyhq.com/nomos job-boards.greenhouse.io/awin ' +
  'fact-finder.jobs.personio.com finnofleet.jobs.personio.com jobs.ashbyhq.com/dandy job-boards.greenhouse.io/intercom aignostics.teamtailor.com fuchs-eule.jobs.personio.com apply.workable.com/circonomit ' +
  'job-boards.greenhouse.io/sprengnetter gematik.jobs.personio.de jobs.ashbyhq.com/trading212 dance.recruitee.com getpress-gmbh.jobs.personio.de job-boards.greenhouse.io/akqa governikus.jobs.personio.com ' +
  'jobs.ashbyhq.com/lightspeedhq green-fusion.jobs.personio.com job-boards.eu.greenhouse.io/payhawkio gridfuse.jobs.personio.com apply.workable.com/cowboy jobs.ashbyhq.com/luminovo jobs.lever.co/xsolla ' +
  'hexafarms.jobs.personio.com job-boards.greenhouse.io/pfm holoplot.jobs.personio.com jobs.ashbyhq.com/mirelo job-boards.eu.greenhouse.io/simplesurance hubject-gmbh.jobs.personio.com init-ag.jobs.personio.com ' +
  'jobs.ashbyhq.com/klim job-boards.greenhouse.io/smartlyio apply.workable.com/atleanworld juni.jobs.personio.de knime.jobs.personio.com job-boards.greenhouse.io/ogilvygermany jobs.ashbyhq.com/lemon-markets ' +
  'koppla.jobs.personio.com trustedshops.recruitee.com legalhero.jobs.personio.com job-boards.greenhouse.io/dkbcodefactory jobs.ashbyhq.com/lexroom legartis.jobs.personio.com apply.workable.com/base-com ' +
  'job-boards.greenhouse.io/tide jobs.lever.co/netlight lissi.jobs.personio.com jobs.ashbyhq.com/eye-security meierhofer.jobs.personio.de tomtailorgroup.wd502.myworkdayjobs.com/TomTailor ' +
  'job-boards.eu.greenhouse.io/mentimeter ommax.jobs.personio.com jobs.ashbyhq.com/8returns pair.jobs.personio.com job-boards.greenhouse.io/loizero project-q.jobs.personio.com apply.workable.com/imachines ' +
  'jobs.ashbyhq.com/industrious reflex-aerospace-gmbh.jobs.personio.com job-boards.eu.greenhouse.io/moia rulemapping.jobs.personio.com jobs.ashbyhq.com/kayak job-boards.greenhouse.io/knowbe4 bryter.teamtailor.com ' +
  'seitenbau-gmbh.jobs.personio.com egroup.recruitee.com smartbroker.jobs.personio.com job-boards.greenhouse.io/lawzero apply.workable.com/cara-care jobs.ashbyhq.com/praxipal jobs.lever.co/octoenergy ' +
  'solactive.jobs.personio.com stackmeister-gmbh.jobs.personio.de job-boards.greenhouse.io/emnify jobs.ashbyhq.com/prior-labs super-ai.jobs.personio.com job-boards.greenhouse.io/eucalyptus thermondo.jobs.personio.com ' +
  'jobs.ashbyhq.com/qontext thinkport-gmbh.jobs.personio.de apply.workable.com/getolo job-boards.greenhouse.io/4lu44n1n37w012k travelcircus.jobs.personio.com jobs.ashbyhq.com/watershed wallround.jobs.personio.com ' +
  'job-boards.greenhouse.io/affinidi wire-1.jobs.personio.com jobs.ashbyhq.com/wayflyer xempus.jobs.personio.com job-boards.eu.greenhouse.io/hive jobs.lever.co/mendix xitaso.jobs.personio.com ' +
  'baobabinsurancegmbh.recruitee.com apply.workable.com/shiftmove job-boards.greenhouse.io/quince xolife.jobs.personio.com jobs.ashbyhq.com/whatnot xu-de.jobs.personio.com job-boards.eu.greenhouse.io/readdle70 ' +
  'zollsoft.jobs.personio.com jobs.ashbyhq.com/buena zasta-gmbh.jobs.personio.de job-boards.greenhouse.io/wongdoody apply.workable.com/degura adac-pincamp.jobs.personio.com jobs.ashbyhq.com/gotphoto ' +
  'akhetonics-gmbh.jobs.personio.de job-boards.greenhouse.io/workato alcemy.jobs.personio.de jobs.ashbyhq.com/focused job-boards.greenhouse.io/butternutbox alpas-gmbh.jobs.personio.de jobs.lever.co/malt ' +
  'altagramgroup.jobs.personio.de jobs.ashbyhq.com/clera apply.workable.com/1000heads job-boards.greenhouse.io/gongio apheris.jobs.personio.de forwardearth.recruitee.com archlet.jobs.personio.com ' +
  'jobs.ashbyhq.com/cortea job-boards.greenhouse.io/gympass evrocab-1692891239.teamtailor.com assistme.jobs.personio.com job-boards.greenhouse.io/fgsglobal baupal-gmbh.jobs.personio.de jobs.ashbyhq.com/deepsetai ' +
  'apply.workable.com/adapt1solution black-semiconductor.jobs.personio.de job-boards.greenhouse.io/finanzcheck briink.jobs.personio.com jobs.ashbyhq.com/kuro caeli-wind-gmbh.jobs.personio.de ' +
  'job-boards.greenhouse.io/apaleo swarovski.wd3.myworkdayjobs.com/swarovski cambrium.jobs.personio.com jobs.ashbyhq.com/liqid-lig jobs.lever.co/kolibrigames carbmee.jobs.personio.com job-boards.greenhouse.io/appier ' +
  'apply.workable.com/joomag deepspin-gmbh.jobs.personio.com jobs.ashbyhq.com/neuralframes job-boards.greenhouse.io/applovin dunia.jobs.personio.com nostosgenomics.recruitee.com ficushealth.jobs.personio.com ' +
  'jobs.ashbyhq.com/passionfroot job-boards.greenhouse.io/artefact flex-capital-management-gmbh.jobs.personio.com holocene-gmbh.jobs.personio.com apply.workable.com/q-energy job-boards.greenhouse.io/cresta ' +
  'jobs.ashbyhq.com/perplexity honeysales-gmbh.jobs.personio.de hypatos-gmbh.jobs.personio.com job-boards.greenhouse.io/digitalservice jobs.ashbyhq.com/platform-engineering juna-ai.jobs.personio.de ' +
  'job-boards.greenhouse.io/flatironhealth jobs.lever.co/lalamove kugu.jobs.personio.de jobs.ashbyhq.com/qlub apply.workable.com/we-are-social-1 liveeo-gmbh.jobs.personio.de job-boards.greenhouse.io/gallup ' +
  'mediaire.jobs.personio.de jobs.ashbyhq.com/quantcast motiontag.jobs.personio.de job-boards.greenhouse.io/internationalcopyrightenterpriseservices nebul-bv.jobs.personio.com nucsai.recruitee.com ' +
  'jobs.ashbyhq.com/stackfuel nia.jobs.personio.de job-boards.greenhouse.io/jetbrains apply.workable.com/goodtime noxtua.jobs.personio.de jobs.ashbyhq.com/superhuman%20platform%20inc job-boards.greenhouse.io/kadmos3 ' +
  'audibene.teamtailor.com polarise.jobs.personio.de polyteia.jobs.personio.de job-boards.greenhouse.io/kazimi jobs.ashbyhq.com/voyfai jobs.lever.co/360learning real-digital.jobs.personio.de ' +
  'smart-steel-technologies-gmbh.jobs.personio.de job-boards.greenhouse.io/planetlabs apply.workable.com/apm-monaco jobs.ashbyhq.com/vrey sparxity.jobs.personio.com job-boards.greenhouse.io/proalphagroup ' +
  'spread-gmbh.jobs.personio.de jobs.ashbyhq.com/aerovect stark.jobs.personio.com job-boards.greenhouse.io/linkedinjobs studysmarter.jobs.personio.de plantix.recruitee.com apply.workable.com/cloudfactory ' +
  'jobs.ashbyhq.com/ashby tawo-gmbh.jobs.personio.de job-boards.greenhouse.io/ubiquiti traide-ai.jobs.personio.com jobs.ashbyhq.com/checkly vanilla-steel-gmbh.jobs.personio.com job-boards.greenhouse.io/zattoo ' +
  'jobs.lever.co/agicap vara.jobs.personio.de job-boards.greenhouse.io/atolls vivid.jobs.personio.de jobs.ashbyhq.com/clipbook apply.workable.com/hack-the-box-ltd workist-gmbh.jobs.personio.de ' +
  'job-boards.greenhouse.io/dept bees-bears-gmbh.jobs.personio.com jobs.ashbyhq.com/cuspai civey-gmbh.jobs.personio.com job-boards.greenhouse.io/gropyus feather.jobs.personio.com jobs.ashbyhq.com/deepslate ' +
  'fielmann.wd3.myworkdayjobs.com/external finoa.jobs.personio.com job-boards.greenhouse.io/ionos2 apply.workable.com/modash zeotap.recruitee.com juit.jobs.personio.com jobs.ashbyhq.com/elevenlabs ' +
  'job-boards.greenhouse.io/leasingmarkt juvigo-gmbh.jobs.personio.com jobs.lever.co/justwatch miles-mobility.jobs.personio.com jobs.ashbyhq.com/krakentech job-boards.greenhouse.io/ojin merantix.jobs.personio.com ' +
  'apply.workable.com/rhondos-inc merantix-momentum.jobs.personio.com jobs.ashbyhq.com/mimica job-boards.greenhouse.io/orcristtechnologies cluetech.teamtailor.com samedi-de.jobs.personio.com ' +
  'job-boards.greenhouse.io/think-cell spotmyenergy.jobs.personio.com jobs.ashbyhq.com/mistral.ai aroundhome.jobs.personio.com job-boards.eu.greenhouse.io/thequalitygroupgmbh1 coffeecircle.jobs.personio.com ' +
  'jobs.ashbyhq.com/motherduck apply.workable.com/focusrite everphone.jobs.personio.com job-boards.greenhouse.io/adyen giata.jobs.personio.com amperecloud.recruitee.com jobs.ashbyhq.com/plentific ' +
  'jobs.lever.co/appsamurai mammaly.jobs.personio.com job-boards.greenhouse.io/formlabs samedi.jobs.personio.com jobs.ashbyhq.com/airwallex job-boards.greenhouse.io/tripactions ubitricity-gmbh.jobs.personio.com ' +
  'apply.workable.com/xcelirate vicoland.jobs.personio.com jobs.ashbyhq.com/pennylane job-boards.greenhouse.io/airbnb voiio.jobs.personio.com').split(' ').map(x => 'https://' + x);
// "1. Set up" adds what is missing to the "Also applied" tab: applications your applications tab doesn't show, or where the email didn't name the role. " | " means: one of these.
const ALSO_APPLIED = [
  ['Example Company', 'Junior Data Analyst']
];
// Same company, different names
const ALIAS = { 'lieferando': 'just eat takeaway', 'takeaway': 'just eat takeaway', 'joinbeam': 'beam ai', 'beam': 'beam ai', 'finmid com': 'finmid' };

/* ========== Menu ========== */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Job Finder')
    .addItem('1. Set up', 'setUp')
    .addItem('2. Find jobs now', 'findJobs')
    .addItem('3. Run every morning', 'startDaily')
    .addSeparator()
    .addItem('Add the Berlin company list', 'addCompanies')
    .addItem('Check skipped jobs again', 'recheckSkipped')
    .addItem('Make it pretty', 'makePretty')
    .addItem('Stop the morning run', 'stopDaily')
    .addToUi();
}
function say_(text, sec) { SpreadsheetApp.getActive().toast(text, 'Job Finder', sec || 8); }

function setUp() {
  SpreadsheetApp.getActive().setSpreadsheetTimeZone(ZONE);
  const s = tab_(SETTINGS_TAB, SET_HEAD), m = tab_(MANUAL, MANUAL_HEAD);
  const have = rows_(s).map(r => String(r[0]).trim());
  SET_ROWS.filter(r => have.indexOf(r[0]) < 0).forEach(r => s.getRange(s.getLastRow() + 1, 1, 1, 3).setValues([r]));
  const same = r => plain_(r[0]) + '|' + cleanTitle_(r[1]), sent = new Set(rows_(m).map(same)), more = ALSO_APPLIED.filter(r => !sent.has(same(r)));
  if (more.length) m.getRange(m.getLastRow() + 1, 1, more.length, 2).setValues(more);
  tab_(JOBS, JOB_HEAD); tab_(SKIPPED, SKIP_HEAD); tab_(EMAILS, EMAIL_HEAD);
  addCompanies();
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'findJobs')) startDaily();   // moves an existing morning run to the new time
  arrange_();
  say_(applications_().length ? 'Ready. Next: "2. Find jobs now".' : 'Ready, but I can\'t find your applications. Their tab needs the columns Company and Role.', 12);
}
// Your two daily tabs come first. The ones you rarely need are hidden: open them with the three lines at the bottom left
function arrange_() {
  const ss = SpreadsheetApp.getActive();
  [JOBS, TODAY].forEach(n => { ss.setActiveSheet(ss.getSheetByName(n)); ss.moveActiveSheet(1); });
  [COMPANIES, SKIPPED, SETTINGS_TAB, EMAILS].forEach(n => ss.getSheetByName(n).hideSheet());
}
function addCompanies() {
  const tab = tab_(COMPANIES, COMPANY_HEAD), all = rows_(tab), have = new Set();
  const id = l => { const p = parseLink_(String(l)); return p ? p.type + p.slug.toLowerCase().replace(/^(eu|us)\|/, '').replace(/\.jobs\.personio\.(de|com)$/, '') : String(l).trim(); };
  const good = all.filter(r => { const k = id(r[0]); if (!k || GONE.test(String(r[0])) || have.has(k)) return false; have.add(k); return true; });   // broken, empty and double rows go
  if (good.length < all.length) writeAll_(tab, COMPANY_HEAD, good);
  const add = COMPANY_LINKS.filter(l => !GONE.test(l) && !have.has(id(l)));
  if (add.length) tab.getRange(tab.getLastRow() + 1, 1, add.length, 1).setValues(add.map(l => [l]));
  makePretty();
  say_(add.length + ' companies added. Now choose "2. Find jobs now".', 10);
}
function startDaily() {
  stopDaily();
  ScriptApp.newTrigger('findJobs').timeBased().everyDays(1).atHour(9).inTimezone(ZONE).create();
  say_('It will run every morning between 9 and 10.');
}
function stopDaily() {
  ScriptApp.getProjectTriggers().filter(t => ['findJobs', 'continueRun'].indexOf(t.getHandlerFunction()) >= 0).forEach(t => ScriptApp.deleteTrigger(t));
}
// If a run needs more time than Google allows, it continues by itself a minute later
function continueRun() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'continueRun').forEach(t => ScriptApp.deleteTrigger(t));
  findJobs();
}
function recheckSkipped() {
  const s = tab_(SKIPPED, SKIP_HEAD);
  writeAll_(s, SKIP_HEAD, rows_(s).filter(r => String(r[3]).indexOf(APPLIED) === 0));
  findJobs();
}

/* ========== Main run ========== */
function findJobs() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(1000)) { say_('It\'s already running. Please wait a moment.'); return; }
  try { run_(); } finally { lock.releaseLock(); }
}

let STOP_AT = Infinity;
function run_() {
  const started = Date.now(), today = new Date(), set = settings_();
  STOP_AT = started + 230000;                                               // Google stops a script after 6 minutes, and saving needs time, too
  const jobsTab = tab_(JOBS, JOB_HEAD), compTab = tab_(COMPANIES, COMPANY_HEAD), skipTab = tab_(SKIPPED, SKIP_HEAD);
  let table = rows_(jobsTab).map(r => toJob_(r));
  const skipRows = rows_(skipTab), apps = applications_(skipRows, table);
  const seen = new Set(), isTitle = r => r[3] === 'Title filter', skippedLinks = new Set(skipRows.filter(r => !isTitle(r)).map(r => r[4])), titleLinks = new Set(skipRows.filter(isTitle).map(r => r[4])), byLink = {};
  table.forEach(j => { byLink[j['Link']] = j; seen.add(j['Link']); if (j['Status'] !== 'Closed') seen.add(key_(j['Company'], j['Title'])); });   // a closed job may be posted again
  const added = [], skipped = [], live = {};
  let moved = 0, titles = 0;
  const skip = (company, title, reason, link) => { if (!skippedLinks.has(link)) { skippedLinks.add(link); skipped.push([today, company, title, reason, link]); } };
  const drop = (j, reason) => { j.gone = true; skip(j['Company'], j['Title'], reason + (j['My notes'] ? '. Your note: ' + j['My notes'] : ''), j['Link']); };

  const home = j => set.cities[0] && aliases_(set.cities[0]).some(c => String(j.location).toLowerCase().indexOf(c) >= 0) ? 1 : 0;
  const check = list => list.slice().sort((a, b) => home(b) - home(a)).forEach(job => {
    const row = byLink[job.url];
    if (row) {                                                             // already in the list: refresh it with today's information
      if (row['Status'] === 'Closed' && /No longer listed/.test(row['Check first'])) { row['Status'] = 'New'; row['Check first'] = ''; }
      if (['New', 'Interested'].indexOf(row['Status']) < 0) return;
      const v = judge_(job, today, set, apps);
      if (v.keep) ['Priority', 'Points', 'Company', 'Location', 'Your skills in the ad', 'German', 'Years asked', 'Check first', 'Posted'].forEach(h => row[h] = v.row[h]);
      else if (v.reason !== APPLIED && row['Status'] === 'New') drop(row, v.reason || 'Not your kind of job');
      return;
    }
    const k = key_(job.company, job.title);
    if (!job.url || seen.has(job.url) || skippedLinks.has(job.url) || seen.has(k)) return;
    const v = judge_(job, today, set, apps);
    if (v.keep) { seen.add(job.url); seen.add(k); added.push(v.row); }
    else if (v.reason) skip(job.company, job.title, v.reason, job.url);
    else if (v.title && set.logTitles && titles < 300 && !titleLinks.has(job.url)) { titles++; titleLinks.add(job.url); skipped.push([today, job.company, job.title, 'Title filter', job.url]); }
  });

  // Companies, ten at a time. If time runs out, the next run starts where this one stopped.
  const list = rows_(compTab), results = list.map(r => [r[1], r[2], r[3]]), props = PropertiesService.getDocumentProperties();
  // A long list takes several runs. "left" is how many companies are still missing today, so it stops after one full round
  const day0 = Utilities.formatDate(today, ZONE, 'yyyy-MM-dd'), goOn = props.getProperty('day') === day0 ? Number(props.getProperty('left') || 0) : 0;
  const from = Number(props.getProperty('next') || 0) % Math.max(list.length, 1), todo = goOn > 0 ? Math.min(goOn, list.length) : list.length;
  let next = -1, left = 0, failed = 0;
  for (let n = 0; n < todo; n += 10) {
    if (Date.now() - started > 170000) { next = (from + n) % list.length; left = todo - n; break; }
    const group = [];
    for (let g = n; g < Math.min(n + 10, todo); g++) {
      const i = (from + g) % list.length, entry = String(list[i][0] || '').trim(), src = parseLink_(entry);
      if (!entry) continue;
      if (src && FEEDS[src.type]) group.push({ i: i, src: src, urls: FEEDS[src.type].urls(src.slug) });
      else { results[i] = [src ? 'SmartRecruiters' : '', src ? 'Not read: this system doesn\'t allow it. Use its job alerts' : /^https?:/.test(entry) ? 'Problem: I can\'t read this page. Click Apply on one of its jobs and paste that address' : 'Problem: paste a link to one of its jobs', today]; if (!src) failed++; }
    }
    const pages = fetchAll_(group.reduce((a, x) => a.concat(x.urls), []));
    group.forEach(x => {
      let note;
      try {
        const jobs = FEEDS[x.src.type].read(x.src.slug, x.urls.map(u => pages[u]));
        if (!jobs.partial) live[x.src.type + ':' + x.src.slug] = new Set(jobs.map(j => j.url));
        check(jobs);
        note = jobs.length + ' open jobs, ' + jobs.filter(j => placeOk_(j, set)).length + ' in your area';
      } catch (e) {
        const busy = x.urls.some(u => CODES[u] === 429 || CODES[u] >= 500);
        if (!busy) failed++;
        note = busy ? 'No answer right now. I\'ll try again next time' : 'Problem: ' + String(e.message || e).slice(0, 90);
      }
      results[x.i] = [SYSTEM_NAMES[x.src.type], note, today];
    });
  }
  if (results.length) compTab.getRange(2, 2, results.length, 3).setValues(results);
  props.setProperties({ next: String(Math.max(next, 0)), left: String(left), day: day0 });
  if (next >= 0) ScriptApp.newTrigger('continueRun').timeBased().after(60000).create();

  let arbeitnow = '';
  try { check(readArbeitnow_()); } catch (e) { arbeitnow = ' Arbeitnow didn\'t answer.'; }
  check(readEmails_());                                                    // last, so the full ad from the company wins

  // Update jobs already in the list
  table.filter(j => !j.gone).forEach(j => {
    if (j['Status'] === 'New' && (/^smartrecruiters/.test(j['Source']) || (j['Source'] === 'Arbeitnow' && !GERMAN_SITE.test(j['Link'])))) { drop(j, 'Can\'t be checked automatically'); return; }
    const open = live[j['Source']], lang = otherLanguage_(j['Title'], '');
    if (j['Status'] === 'New' && (lang || !titleOk_(j['Title']) || (ABROAD.test(j['Location']) && !cityIn_(j['Location'], set) && !/german|\+\d+ more/i.test(j['Location'])))) { drop(j, lang ? lang + ' required' : 'Not your kind of job'); return; }
    if (['New', 'Interested'].indexOf(j['Status']) >= 0) {
      const lost = open && !open.has(j['Link']), old = /Arbeitnow|Email/.test(j['Source']) && j['Status'] === 'New' && ageDays_(j['Posted'] || j['Found on'], today) > set.maxAge;
      if (lost || old) { j['Status'] = 'Closed'; j['Check first'] = lost ? 'No longer listed' : 'Too old, probably closed'; }
    }
    j['Applied before'] = appliedText_(apps, j['Company'], set);
    j['Check first'] = String(j['Check first'] || '').split(', ').filter(x => x && !/^(Same as|Applied here)/.test(x)).concat(warning_(apps, j['Company'], j['Title'])).join(', ');
  });
  // Jobs you've applied for leave this tab, so everything in it is really new
  table = table.filter(j => !j.gone).filter(j => {
    if (j['Status'] !== 'Applied' && !sameJob_(apps, j['Company'], j['Title'])) return true;
    drop(j, APPLIED); moved++;
    return false;
  });

  table = table.filter(j => j['Status'] !== 'Closed' || j['My notes'] || ageDays_(j['Found on'], today) < 30);
  const all = added.concat(table).sort((a, b) => done_(a) - done_(b) || (Number(b['Points']) || 0) - (Number(a['Points']) || 0) || (new Date(b['Found on']) - new Date(a['Found on']) || 0));
  writeAll_(jobsTab, JOB_HEAD, all.map(j => JOB_HEAD.map(h => j[h] === undefined ? '' : j[h])));
  const day = d => Utilities.formatDate(new Date(d), ZONE, 'yyyy-MM-dd'), fresh = all.filter(j => !done_(j) && j['Found on'] && day(j['Found on']) === day(today));
  const info = text => TODAY_HEAD.map(h => h === 'Title' ? text : h === 'Found on' ? today : ''), lines = fresh.map(short_);
  if (next >= 0) lines.unshift(info('Please wait: ' + (list.length - left) + ' of ' + list.length + ' companies read, it continues by itself'));
  writeAll_(tab_(TODAY, TODAY_HEAD), TODAY_HEAD, lines.length ? lines : [info('No new jobs today')]);
  const rest = skipped.concat(skipRows), sent = rest.filter(r => String(r[3]).indexOf(APPLIED) === 0);   // applied jobs are never forgotten
  const listed = new Set(all.map(j => j['Link']));
  writeAll_(skipTab, SKIP_HEAD, sent.concat(rest.filter(r => String(r[3]).indexOf(APPLIED) !== 0 && !isTitle(r)).slice(0, 5000), rest.filter(r => isTitle(r) && !listed.has(r[4])).slice(0, 300)));
  makePretty(next >= 0);
  say_(fresh.length + ' new jobs today (see "New today"), ' + skipped.length + ' skipped.' + (moved ? ' ' + moved + ' moved out because you already applied.' : '') + (failed ? ' ' + failed + ' companies had a problem.' : '') + arbeitnow + (next >= 0 ? ' ' + (list.length - left) + ' of ' + list.length + ' companies read, it continues by itself.' : ''), 12);
}

const short_ = j => {
  const german = { 'mentioned': 'German mentioned', 'B1 asked': 'German B1' }[j['German']] || '';
  const more = { 'Why it fits': String(j['Your skills in the ad'] || '').split(', ').slice(0, 4).join(', '),
    'Watch out': [j['Years asked'] ? 'Asks for ' + j['Years asked'] + ' years' : '', german, j['Applied before'] ? 'Applied here ' + j['Applied before'] : '', j['Check first']].filter(x => x).join(', ') };
  return TODAY_HEAD.map(h => more[h] !== undefined ? more[h] : j[h] === undefined ? '' : j[h]);
};
// Runs by itself when you change a status in "New today" or "New jobs", and changes it in the other tab too
function onEdit(e) {
  const from = e.range.getSheet(), name = from.getName(), heads = { [TODAY]: TODAY_HEAD, [JOBS]: JOB_HEAD };
  if (!heads[name] || e.range.getRow() < 2) return;
  const other = name === TODAY ? JOBS : TODAY, to = SpreadsheetApp.getActive().getSheetByName(other), col = (n, h) => heads[n].indexOf(h) + 1, c = col(name, 'Status');
  if (!to || to.getLastRow() < 2 || c < e.range.getColumn() || c >= e.range.getColumn() + e.range.getNumColumns()) return;
  const links = to.getRange(2, col(other, 'Link'), to.getLastRow() - 1, 1).getValues().map(r => r[0]);
  for (let i = 0; i < e.range.getNumRows(); i++) {
    const row = e.range.getRow() + i, link = from.getRange(row, col(name, 'Link')).getValue(), at = links.indexOf(link);
    if (link && at >= 0) to.getRange(at + 2, col(other, 'Status')).setValue(from.getRange(row, c).getValue());
  }
}
const done_ = j => ['Applied', 'Not for me', 'Closed'].indexOf(j['Status']) >= 0 ? 1 : 0;
const toJob_ = r => { const o = {}; JOB_HEAD.forEach((h, i) => o[h] = r[i]); return o; };
const ageDays_ = (d, today) => d ? (today - new Date(d)) / 864e5 : 0;

/* ========== Deciding about one job ========== */
function titleOk_(raw) {
  const t = String(raw).replace(/[’‘`]/g, "'").replace(/\(\s*(senior|sr\.?)\s*\)/ig, ' ');
  return (CORE.test(t) || ALSO.test(t)) && !TITLE_NO.test(t) && !NEVER.test(t) && (!ENGINEER.test(t) || ENGINEER_OK.test(t)) && (!SENIOR.test(t) || JUNIOR.test(t));
}
function judge_(job, today, set, apps) {
  const title = job.title.replace(/[’‘`]/g, "'"), junior = JUNIOR.test(title), intern = INTERN.test(title);
  if (job.vague && job.more && titleOk_(title)) { try { job.text = job.more(); } catch (e) { /* decide without it */ } }
  if (!placeOk_(job, set) || (intern && !set.interns)) return { keep: false };
  if (!titleOk_(title)) return { keep: false, title: true };
  const age = ageDays_(job.posted, today);
  if (/Arbeitnow|Email/.test(job.source) && age > set.maxAge) return { keep: false };
  if (sameJob_(apps, job.company, title)) return { keep: false, reason: APPLIED };

  if (!job.text && job.more) { try { job.text = job.more(); } catch (e) { job.text = ''; } }
  const text = job.text || '', years = yearsAsked_(text), other = otherLanguage_(title, text), skills = skills_(text);
  let german = germanLevel_(title + '. ' + text);
  if (german === 'required' || german === 'ad is in German') return { keep: false, reason: german === 'required' ? 'German required' : 'Ad is in German' };
  if (other) return { keep: false, reason: other + ' required' };
  if (years > set.maxYears) return { keep: false, reason: 'Asks for ' + years + '+ years' };
  const core = CORE.test(title), email = job.source === 'Email';
  if (!core && !junior && !intern && !email && !(years > 0 && years <= 2) && skills.names.length < 3) return { keep: false, title: true };
  if (!text) german = 'unknown';

  const notes = warning_(apps, job.company, title), warned = notes.length, orSenior = /\(\s*(senior|sr\.?)\s*\)/i.test(title);
  const early = /(start(ing|s)?|from|as of|ab|beginn)[^.\n]{0,20}((january|february|march|jan|feb|mar)\.? 2027|0?1\.0[123]\.2027)/i.test(text), spring = /(april|spring|q2|second quarter)[^.\n]{0,12}2027/i.test(text);
  const asap = /\b(asap|as soon as possible|immediate(ly)? (start|available)|start immediately|ab sofort|nächstmöglich\w*)\b/i.test(text.replace(/(get back|come back|reach out|respond|reply|contact you|feedback|hear from|in touch|melden)[^.\n]{0,60}(asap|as soon as possible)/gi, ' ')), several = /several years|many years|extensive experience|mehrjährig/i.test(text);
  const months = title.match(/\b(\d{1,2})[- ]months?\b/i), short = months && Number(months[1]) <= 6 && !intern;
  if (german === 'unknown') notes.push(email ? 'Open the ad, only the title is known' : 'Read the ad, I couldn\'t');
  const elsewhere = ABROAD.test(title) && !cityIn_(title, set);
  if (elsewhere) notes.push('For another country?');
  if (orSenior) notes.push('Also hiring seniors');
  if (intern && /(currently|must be|are) (enrolled|pursuing|studying)|enrolled (student|at|in)|immatrikuliert|(mandatory|compulsory) internship|pflichtpraktikum/i.test(text)) notes.push(/recent(ly)? (graduat|complet|finish)|graduates|just (finished|graduated|completed)/i.test(text) ? 'Graduates seem OK' : 'Students only?');
  if (spring) notes.push('Starts in spring 2027'); else if (early) notes.push('Starts before April'); else if (asap) notes.push('Wants a quick start');
  if (several) notes.push('Asks for "several years"');
  if (short) notes.push('Only ' + months[1] + ' months');
  const partTime = job.partTime || /\bpart[- ]?time\b|teilzeit/i.test(title);
  if (partTime) notes.push('Part-time');
  if (!cityIn_(job.location, set) && !/german|deutschland/i.test(job.location + ' ' + text)) notes.push('Is Germany OK?');
  if (/(no|not|unable|cannot|can't)[^.\n]{0,40}(visa|sponsor)/i.test(text)) notes.push('No visa help');
  const pay = pay_(text);
  if (pay) notes.push('Pay: ' + pay);
  if (age > 365) notes.push('Very old ad, may not be a real opening'); else if (age > 60) notes.push('Open for ' + Math.round(age) + ' days');

  const n = countApplied_(apps, job.company), l = job.location.toLowerCase(), first = set.cities[0] && aliases_(set.cities[0]).some(c => l.indexOf(c) >= 0);
  const fit = FIT.test(title), place = first ? 3 : cityIn_(job.location, set) ? 0 : notes.indexOf('Is Germany OK?') >= 0 ? -1 : 2;
  let p = (core ? 3 : 1) + (junior ? 2 : 0) - (intern && !fit ? 1 : 0) + skills.points + (fit ? 3 : 0) - (LESS.test(title) ? 3 : 0) - (notes.indexOf('Students only?') >= 0 ? 2 : 0);
  p += { 'English at work': 2, 'a plus': 1, 'basic is enough': 1, 'not mentioned': 0, 'mentioned': -2, 'B1 asked': -1, 'unknown': -1 }[german] || 0;
  p += (years > 0 && years <= 2 ? 1 : years >= 4 ? -3 : years === 3 ? -1 : 0) - (several ? 2 : 0) + (spring ? 2 : early || asap ? -1 : 0);
  p += place + (!job.posted ? 0 : age <= 3 ? 2 : age <= 10 ? 1 : age > 365 ? -4 : age > 90 ? -2 : age > 60 ? -1 : 0);
  p -= (n >= set.limit ? 2 : 0) + (warned ? 2 : 0) + (orSenior ? 3 : 0) + (elsewhere ? 3 : 0) + (short ? 3 : 0) + (partTime ? 2 : 0) + (ENGINEER.test(title) ? 3 : 0) + (!junior && /\b(product (owner|manager|lead)|enablement|trainer)\b/i.test(title) ? 2 : 0);
  const row = { 'Priority': p >= 10 ? 'Look first' : p >= 6 ? 'Worth a look' : 'Stretch', 'Points': p, 'Company': job.company, 'Title': job.title, 'Location': shortPlace_(job.location, set), 'Status': 'New', 'Your skills in the ad': skills.names.join(', '),
    'Applied before': appliedText_(apps, job.company, set), 'German': german, 'Years asked': years ? years + '+' : '', 'Check first': notes.join(', '), 'Posted': job.posted || '', 'Found on': today, 'My notes': '', 'Link': job.url, 'Source': job.source };
  return { keep: true, row: row };
}
// The first amount that can be a yearly salary. Budgets ("€20,000 per year to spend on AI tools") and amounts under 25,000 don't count
function pay_(text) {
  const re = /(?:€|EUR)\s?\d{2,3}(?:[.,]\d{3}|\s?k)\s?(?:€|EUR)?(?:\s?(?:-|–|—|to)\s?(?:€|EUR)?\s?\d{2,3}(?:[.,]\d{3}|\s?k))?|\d{2,3}[.,]\d{3}\s?(?:€|EUR)(?:\s?(?:-|–|—|to)\s?\d{2,3}[.,]\d{3}\s?(?:€|EUR))?/ig;
  let m;
  while ((m = re.exec(text))) {
    if (Number(m[0].match(/\d{2,3}/)[0]) >= 25 && !/^[^.\n]{0,30}\b(to spend|budget|allowance)\b/i.test(text.slice(m.index + m[0].length))) return m[0].trim();
  }
  return '';
}
function skills_(text) {
  const hit = SKILLS.filter(s => s.slice(2).some(r => r.test(text)));
  return { names: hit.map(s => s[0]), points: Math.min(5, hit.reduce((a, s) => a + s[1], 0)) };
}

const ALIASES = { munich: ['munich', 'münchen'], cologne: ['cologne', 'köln', 'koeln'], 'düsseldorf': ['düsseldorf', 'dusseldorf', 'duesseldorf'], nuremberg: ['nuremberg', 'nürnberg'], hanover: ['hanover', 'hannover'], zurich: ['zurich', 'zürich'], vienna: ['vienna', 'wien'] };
function aliases_(city) { const k = Object.keys(ALIASES).find(a => ALIASES[a].indexOf(city) >= 0); return k ? ALIASES[k] : [city]; }
function cityIn_(place, set) { const l = String(place).toLowerCase(); return set.cities.find(c => aliases_(c).some(a => l.indexOf(a) >= 0)) || ''; }
function placeOk_(job, set) {
  const l = (job.location || '').toLowerCase().trim();
  if (cityIn_(l, set)) return true;
  if (!set.remote || !(job.remote || /remote/.test(l))) return false;
  if (/german|deutschland|europe|emea|\beu\b|\bde\b/.test(l)) return true;
  if (ABROAD.test(l)) return false;
  return job.source === 'Arbeitnow' || !l || /^(fully |100% )?remote\b[\s\-–—\/(]*(hybrid|full[- ]?time|all|first|friendly)?\)?$/.test(l);   // just "Remote"
}
function shortPlace_(place, set) {
  const parts = String(place || '').split(';').map(x => x.trim()).filter(String);
  if (!parts.length) return '';
  const city = cityIn_(place, set);
  const first = city ? city.replace(/(^|[\s-])\S/g, m => m.toUpperCase()) : parts[0].replace(/,\s*\w{2}$/, '');
  if (/ \+\d+ more$/.test(first)) return first;
  return parts.length > 1 ? first + ' +' + (parts.length - 1) + ' more' : first;
}

function germanLevel_(text) {
  if (isGermanText_(text)) return 'ad is in German';
  const optional = /(\bplus\b|nice[- ]to[- ]have|advantage|bonus|preferred|preferably|beneficial|desir(e)?able|helpful|welcome|von vorteil|wünschenswert|optional|\basset\b|ideally)/i;
  const basic = /\b(basic|conversational|elementary|beginner|a1|a2)\b|willing(ness)? to learn/i;
  const needless = /(not|isn't|n't|no longer)( strictly| absolutely)? (required|needed|necessary|mandatory|a must|expected)|no german\b/i;
  const hard = /(\brequired\b|mandatory|\bmust\b|essential|verhandlungssicher|muttersprach|prerequisite)/i;
  const needed = /(fluent|fluency|native|bilingual|business[- ]level|business[- ]fluent|proficien|excellent|very good|strong|professional|\bc1\b|\bc2\b|\bb2\b|fließend|sehr gute|gute deutsch)/i;
  const others = /\b(french|spanish|dutch|italian|polish|turkish|portuguese|swedish|danish|norwegian|finnish|czech|arabic|russian|(additional|other|further|another|any) (european )?languages?)\b/i;
  const rank = { 'not mentioned': 0, 'basic is enough': 1, 'a plus': 1, 'B1 asked': 2, 'mentioned': 3, 'required': 4 };
  let level = 'not mentioned', nice = false, english = false;
  text.replace(/\([^)]*(additional|other|further) languages[^)]*\)/gi, '').split(/[.!?;•\n]+/).forEach(s => {
    if (s.trim().split(/\s+/).length <= 6) {
      if (/^\s*(nice[- ]to[- ]haves?|bonus( points)?|preferred( qualifications)?|a plus)\b/i.test(s)) nice = true;
      else if (/(requirement|must[- ]have|your profile|what we offer|benefits|why |about |responsibilit|who you are|your tasks)/i.test(s)) nice = false;
    }
    if (!/\b(german|deutsch\w*)\b/i.test(s)) return;
    if (/\bgerman (market|law|labou?r|tax|company|companies|customers?|startup|economy|statutory|public|engineering|classes|courses|lessons|language (classes|courses|lessons))\b/i.test(s) && !needed.test(s) && !hard.test(s)) return;
    // Keep only what is said about German: drop parts about other languages, and "fluent in English" when German isn't joined to it
    const c = s.split(/,| - | – | — /).filter(x => /\b(german|deutsch\w*)\b/i.test(x) || !(others.test(x) || /\benglish\b/i.test(x))).join(', ')
      .replace(/\b(fluent|fluency|native|proficien\w*|excellent|very good|strong|professional|business[- ]level)\b(?:(?!german|deutsch)[^,()\n]){0,30}\benglish\b(?!\s*(\([^)]*\)\s*)?(and|&|\+|\/|as well as)\s*(german|deutsch))/gi, 'english');
    const speaks = /german[- ]speak(er|ing)(?![- ](market|countr|region|area|custom|client|world))/i.test(c), either = /english or german|german or english/i.test(c);
    let l;
    if (needless.test(c)) { l = 'a plus'; english = true; }
    else if (nice || either) l = 'a plus';
    else if (hard.test(c) && !basic.test(c)) l = 'required';
    else if (optional.test(c)) l = 'a plus';
    else if (basic.test(c)) l = 'basic is enough';
    else if (/\bb1\b/i.test(c)) l = 'B1 asked';
    else l = needed.test(c) || speaks ? 'required' : 'mentioned';
    if (rank[l] > rank[level]) level = l;
  });
  if (rank[level] < 2 && (english || /(working|company|office|business|team|corporate|work) language is english|english is our (working|company|office|business|team|main|corporate)|english[- ]speaking (team|environment|office|workplace)|english as (our|the) (working|company)/i.test(text))) return 'English at work';
  return level;
}
function isGermanText_(text) {
  const w = text.toLowerCase().match(/[a-zäöüß]+/g) || [];
  if (w.length < 40) return false;
  const de = new Set('und der die das mit für wir du dich ist im ein eine von zu auf bei uns deine oder'.split(' ')), en = new Set('and the with for we you is in a of to on our your or are will as'.split(' '));
  let d = 0, e = 0;
  w.forEach(x => { if (de.has(x)) d++; if (en.has(x)) e++; });
  return d > e;
}
function otherLanguage_(title, text) {
  const langs = 'french|spanish|dutch|flemish|italian|polish|turkish|portuguese|swedish|danish|norwegian|finnish|czech|slovak|hungarian|romanian|bulgarian|croatian|greek|russian|ukrainian|arabic|hebrew|korean|japanese|chinese|mandarin|cantonese|thai|vietnamese';
  const says = title.match(/\b([a-z]+)[- ]speak(?:er|ing)\b/i);
  if (says && !/^(english|german|hindi|native|public)$/i.test(says[1])) return says[1];
  let m = title.match(new RegExp('\\b(' + langs + ')\\b(?! (market|region|expansion))', 'i'));
  if (m) return m[1];
  m = text.match(new RegExp('\\b(?:fluent|native|fluency|proficien\\w*|business[- ]level)\\b[^.;\\n]{0,30}\\b(' + langs + ')\\b([^.;\\n]{0,40})', 'i'));
  return m && !/plus|advantage|nice|bonus|\bor\b/i.test(m[0]) ? m[1] : '';
}
function yearsAsked_(text) {
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const re = /(?:^|[^\d.,])(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:\+|plus)?\s*(?:(?:-|–|to|bis)\s*(?:\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s*\+?)?\s*(?:years?|yrs?|jahre?n?)\b([^.;\n]{0,60})/gi;
  let m, max = 0;
  while ((m = re.exec(text))) {
    const n = words[m[1].toLowerCase()] || Number(m[1]), before = text.slice(Math.max(0, m.index - 45), m.index + 1);
    if (/(founded|we have|we've|our team has|our company|company with|for over|with over|for more than|wir haben|seit)[^.\n]*$/i.test(before)) continue;   // the company talking about itself
    if (/\b(after|every|each|nach|alle)\s*$/i.test(before)) continue;                                                                                  // "a sabbatical after every 4 years"
    if (/(up to|max(imum)?( of)?|no more than|less than|under|bis zu)\s*$/i.test(before)) continue;                                                     // "up to 5 years" is an upper limit
    if (n <= 15 && (/experience|erfahrung|working|work |in a |in an |similar|relevant|role/i.test(m[2]) || /(experience|erfahrung)[^.\n]{0,25}$/i.test(before) || (/^\s*(in|of|as)\b/i.test(m[2]) && /(^|\n|•|around|about|roughly|at least|minimum|ideally|you have|you bring|mindestens)[\s\-–•*]*$/i.test(before)))) max = Math.max(max, n);
  }
  return max;
}

/* ========== Applications you already sent ========== */
function applications_(skipRows, table) {
  const out = [], own = [JOBS, COMPANIES, SKIPPED, SETTINGS_TAB, EMAILS, MANUAL, TODAY];
  SpreadsheetApp.getActive().getSheets().forEach(s => {
    if (own.indexOf(s.getName()) >= 0 || s.getLastRow() < 2) return;
    const v = s.getDataRange().getValues(), low = r => r.map(x => String(x).trim().toLowerCase());
    const h = v.findIndex(r => low(r).indexOf('company') >= 0 && low(r).indexOf('role') >= 0);
    if (h < 0) return;
    const c = low(v[h]).indexOf('company'), t = low(v[h]).indexOf('role');
    v.slice(h + 1).forEach(r => { if (r[c]) out.push(app_(r[c], r[t])); });
  });
  if (!skipRows) return out;                                               // only checking that the tab was found
  // Fill gaps: a known role replaces "Not stated in email" for the same company, otherwise it's added
  const add = (company, role) => {
    const a = app_(company, role);
    if (a.roles.some(r => sameJob_(out, company, r))) return;
    const gap = out.find(x => !x.roles.length && sameCompany_(x.company, a.company));
    if (gap) gap.roles = a.roles; else out.push(a);
  };
  rows_(tab_(MANUAL, MANUAL_HEAD)).forEach(r => { if (r[0]) add(r[0], r[1]); });
  skipRows.filter(r => String(r[3]).indexOf(APPLIED) === 0).forEach(r => add(r[1], r[2]));
  (table || []).filter(j => j['Status'] === 'Applied').forEach(j => add(j['Company'], j['Title']));
  return out;
}
const app_ = (company, role) => ({ company: plain_(company), roles: /not stated|unknown|unclear/i.test(String(role)) ? [] : String(role || '').split(' | ').map(cleanTitle_).filter(String) });

function plain_(s) {
  const p = String(s).toLowerCase().replace(/\b(gmbh|se|ag|inc|ltd|co|kg|group|holding)\b/g, ' ').replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  return ALIAS[p] || p;
}
// "Junior Data Analyst (m/w/d) - Berlin" and "Junior Data Analyst" become the same text
function cleanTitle_(s) {
  return String(s || '').toLowerCase().replace(/[’‘`']/g, '').replace(/&/g, ' and ').replace(/\(?\b(?:[mwfdxig]\s*[\/|,*]\s*){1,3}[mwfdxig*]\b\)?|\(?all genders\)?|\(gn\)|\*in\b|:in\b/g, ' ')
    .replace(/\b(berlin|hamburg|munich|münchen|frankfurt|cologne|köln|düsseldorf|germany|deutschland|hybrid|remote|full[- ]?time|part[- ]?time|vollzeit)\b/g, ' ').replace(/[^a-z0-9äöüß]+/g, ' ').trim();
}
function sameCompany_(a, b) {
  const x = a.replace(/ /g, ''), y = b.replace(/ /g, '');
  return x === y || (Math.min(a.length, b.length) >= 4 && (a.indexOf(b + ' ') === 0 || b.indexOf(a + ' ') === 0)) || (Math.min(x.length, y.length) >= 7 && (x.indexOf(y) === 0 || y.indexOf(x) === 0));
}
const countApplied_ = (apps, company) => apps.filter(x => sameCompany_(x.company, plain_(company))).length;
const words_ = t => Array.from(new Set(cleanTitle_(t).replace(/\binternship\b/g, 'intern').split(' ').filter(w => w.length > 1 && !/^(and|the|for|of|in|im|to|our|role|year|fixed|term|\d+)$/.test(w))));
// 1 = the same words in any order, 0 = nothing in common
function alike_(a, b) {
  const x = words_(a), y = words_(b), both = x.filter(w => y.indexOf(w) >= 0).length;
  return x.length && y.length ? both / (x.length + y.length - both) : 0;
}
function sameJob_(apps, company, title) {
  const c = plain_(company), t = cleanTitle_(title);
  return apps.some(x => sameCompany_(x.company, c) && x.roles.some(r => r === t || alike_(r, t) >= 0.99 || (Math.min(r.length, t.length) >= 14 && (r.indexOf(t) >= 0 || t.indexOf(r) >= 0))));
}
// Not certain, so you decide: a similar title, or a company where the role is unknown
function warning_(apps, company, title) {
  const mine = apps.filter(x => sameCompany_(x.company, plain_(company)));
  if (mine.some(x => x.roles.some(r => alike_(r, title) >= 0.5))) return ['Same as a job you applied for?'];
  if (mine.some(x => !x.roles.length)) return ['Applied here, role unknown'];
  return [];
}
function appliedText_(apps, company, set) { const n = countApplied_(apps, company); return n ? n + 'x' + (n >= set.limit ? ', your limit' : '') : ''; }
const key_ = (company, title) => plain_(company) + '|' + cleanTitle_(title);

/* ========== Reading the job systems ========== */
const SYSTEMS = [
  ['ashby', /jobs\.ashbyhq\.com\/([^\/?#]+)/i], ['greenhouse', /((?:job-)?boards(?:-api)?(?:\.eu)?\.greenhouse\.io\/(?:v1\/boards\/|embed\/job_board\?for=)?[^\/?#&]+)/i], ['lever', /(jobs\.(?:eu\.)?lever\.co\/[^\/?#]+)/i], ['workday', /\/\/([^\/]+\.myworkday(?:jobs|site)\.com\/[^?#]+)/i],
  ['smartrecruiters', /(?:jobs|careers)\.smartrecruiters\.com\/([^\/?#]+)/i], ['recruitee', /(?:^|\/\/)([^.\/]+)\.recruitee\.com/i], ['workable', /apply\.workable\.com\/([^\/?#]+)/i], ['personio', /(?:^|\/\/)([^.\/]+\.jobs\.personio\.(?:de|com))/i], ['teamtailor', /(?:^|\/\/)([^\/]+\.teamtailor\.com)/i]
];
function parseLink_(link) {
  for (let i = 0; i < SYSTEMS.length; i++) {
    const m = link.match(SYSTEMS[i][1]), type = SYSTEMS[i][0];
    if (m) return { type: type, slug: type === 'workday' ? workdaySlug_(m[1]) : /greenhouse|lever/.test(type) ? (/\.eu\./.test(m[1]) ? 'eu|' : 'us|') + decodeURIComponent(m[1].split(/[\/=]/).pop()) : decodeURIComponent(m[1]) };
  }
  return null;
}
// "zalando.wd3.myworkdayjobs.com/en-US/SiteName/job/..." becomes "zalando.wd3.myworkdayjobs.com|zalando|SiteName"
function workdaySlug_(address) {
  const p = address.split('/'), host = p.shift();
  if (/^[a-z]{2}(-[a-z]{2})?$/i.test(p[0])) p.shift();
  return /myworkdaysite/i.test(host) ? [host, p[1], p[2]].join('|') : [host, host.split('.')[0], p[0]].join('|');
}
function daysAgo_(s) {                                                      // "Posted 3 Days Ago"
  const m = String(s || '').match(/(\d+)\+?\s*day/i), n = /today/i.test(s) ? 0 : /yesterday/i.test(s) ? 1 : m ? Number(m[1]) : -1;
  return n < 0 ? null : new Date(Date.now() - n * 864e5);
}
const SYSTEM_NAMES = { ashby: 'Ashby', greenhouse: 'Greenhouse', lever: 'Lever', recruitee: 'Recruitee', workable: 'Workable', personio: 'Personio', teamtailor: 'Teamtailor', workday: 'Workday' };
const kids_ = (e, name) => e.getChildren().filter(c => c.getName() === name);
const kid_ = (e, name) => { const c = kids_(e, name)[0]; return c ? c.getText() : ''; };
const first_ = (pages, read) => { let err = new Error('company not found'); for (let i = 0; i < pages.length; i++) { if (pages[i] === null) continue; try { return read(pages[i]); } catch (e) { err = e; } } throw err; };

// Every system: which addresses to load, and how to read the answer. Pages that failed arrive as null.
const FEEDS = {
  ashby: {
    urls: s => ['https://api.ashbyhq.com/posting-api/job-board/' + encodeURIComponent(s)],
    read: (s, pages) => first_(pages, x => (JSON.parse(x).jobs || []).filter(j => j.isListed !== false).map(j => job_('ashby', s, niceName_(s), j.title, [j.location].concat((j.secondaryLocations || []).map(y => y.location)).filter(Boolean).join('; '), j.jobUrl, j.publishedAt, j.descriptionPlain || strip_(j.descriptionHtml), j.isRemote)))
  },
  greenhouse: {   // the region in the link is tried first, the other one is the backup
    urls: s => { const p = s.split('|'), u = r => 'https://boards-api.' + (r === 'eu' ? 'eu.' : '') + 'greenhouse.io/v1/boards/' + p[1] + '/jobs?content=true'; return p[0] === 'eu' ? [u('eu'), u('us')] : [u('us'), u('eu')]; },
    read: (s, pages) => first_(pages, x => (JSON.parse(x).jobs || []).map(j => job_('greenhouse', s, j.company_name || niceName_(s.split('|')[1]), j.title, (j.location || {}).name, j.absolute_url, j.first_published || j.updated_at, strip_(j.content))))
  },
  lever: {
    urls: s => { const p = s.split('|'); return ['https://api.' + (p[0] === 'eu' ? 'eu.' : '') + 'lever.co/v0/postings/' + p[1] + '?mode=json']; },
    read: (s, pages) => first_(pages, x => JSON.parse(x).map(j => job_('lever', s, niceName_(s.split('|')[1]), j.text, [(j.categories || {}).location].concat((j.categories || {}).allLocations || []).filter((y, i, a) => y && a.indexOf(y) === i).join('; '), j.hostedUrl, j.createdAt,
      [j.descriptionPlain, (j.lists || []).map(y => y.text + '.\n' + strip_(y.content)).join('\n'), j.additionalPlain].join('\n'), j.workplaceType === 'remote')))
  },
  recruitee: {    // the first address stops on 10 February 2027, the second one (XML) isn't affected
    urls: s => ['https://' + s + '.recruitee.com/api/offers', 'https://' + s + '.recruitee.com/api/feeds/offers.xml'],
    read: (s, pages) => first_(pages, x => /^\s*</.test(x)
      ? (r => (r.getName() === 'offer' ? [r] : kids_(r, 'offer').concat(kids_(r, 'offers').reduce((a, o) => a.concat(kids_(o, 'offer')), []))))(XmlService.parse(x).getRootElement()).map(o => job_('recruitee', s, kid_(o, 'company_name') || niceName_(s), kid_(o, 'title'), kid_(o, 'location') || kid_(o, 'city'), kid_(o, 'careers_url') || kid_(o, 'url'), kid_(o, 'published_at') || kid_(o, 'created_at'), strip_(kid_(o, 'description') + '\n' + kid_(o, 'requirements')), kid_(o, 'remote') === 'true'))
      : (JSON.parse(x).offers || []).map(j => job_('recruitee', s, j.company_name || niceName_(s), j.title, j.location || j.city, j.careers_url, j.published_at || j.created_at, strip_(j.description) + '\n' + strip_(j.requirements), j.remote)))
  },
  workable: {
    urls: s => ['https://apply.workable.com/api/v1/widget/accounts/' + s + '?details=true'],
    read: (s, pages) => first_(pages, x => { const d = JSON.parse(x); return (d.jobs || []).map(j => job_('workable', s, d.name || niceName_(s), j.title, [[j.city, j.country].filter(Boolean).join(', ')].concat((j.locations || []).map(y => y.city)).filter(Boolean).join('; '), j.url || j.shortlink, j.published_on || j.created_at, strip_(j.description), j.telecommuting)); })
  },
  personio: {     // English first; if the English text is empty, the original language is used
    urls: s => ['https://' + s + '/xml?language=en', 'https://' + s + '/xml'],
    read: (s, pages) => {
      const list = x => kids_(XmlService.parse(x).getRootElement(), 'position'), words = p => kids_(p, 'jobDescriptions').reduce((a, d) => a.concat(kids_(d, 'jobDescription')), []).map(d => kid_(d, 'name') + '.\n' + strip_(kid_(d, 'value'))).join('\n').trim();
      const original = {};
      if (pages[1]) { try { list(pages[1]).forEach(p => original[kid_(p, 'id')] = words(p)); } catch (e) { /* not needed */ } }
      return first_(pages, x => list(x).map(p => {
        const o = job_('personio', s, niceName_(s.split('.')[0]), kid_(p, 'name'), [kid_(p, 'office')].concat(kids_(p, 'additionalOffices').reduce((a, m) => a.concat(kids_(m, 'office').map(y => y.getText())), [])).filter(Boolean).join('; '), 'https://' + s + '/job/' + kid_(p, 'id'), kid_(p, 'createdAt'), words(p) || original[kid_(p, 'id')] || '');
        o.partTime = /^part-time$/i.test(kid_(p, 'schedule'));
        return o;
      }));
    }
  },
  teamtailor: {
    urls: s => ['https://' + s + '/jobs.rss?offset=0&per_page=100'],
    read: (s, pages) => first_(pages, x => kids_(kids_(XmlService.parse(x).getRootElement(), 'channel')[0], 'item').map(i => {
      const places = kids_(i, 'locations').reduce((a, l) => a.concat(kids_(l, 'location')), []).map(l => kid_(l, 'city') || kid_(l, 'name')).filter(Boolean);
      return job_('teamtailor', s, niceName_(s.split('.')[0]), kid_(i, 'title'), places.join('; '), kid_(i, 'link'), kid_(i, 'pubDate'), strip_(kid_(i, 'description')), /fully|temporary/i.test(kid_(i, 'remoteStatus')));
    }))
  },
  workday: {      // big companies, read page by page
    urls: () => [],
    read: s => {
      const p = s.split('|'), api = 'https://' + p[0] + '/wday/cxs/' + p[1] + '/' + p[2], all = [];
      let total = 1;
      for (let offset = 0; offset < total && offset < 600 && Date.now() < STOP_AT; offset += 20) {
        const d = JSON.parse(get_(api + '/jobs', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ appliedFacets: {}, limit: 20, offset: offset, searchText: '' }) }));
        if (offset === 0) total = d.total || 0;
        if (!(d.jobPostings || []).length) break;
        d.jobPostings.forEach(j => { if (j.title && j.externalPath) all.push(j); });
      }
      const jobs = all.map(j => {
        const o = job_('workday', s, niceName_(p[1]), j.title, j.locationsText, 'https://' + p[0] + (/myworkdaysite/i.test(p[0]) ? '/recruiting/' + p[1] : '') + '/' + p[2] + j.externalPath, daysAgo_(j.postedOn), '');
        o.vague = !j.locationsText || /^\d+ /.test(j.locationsText);              // "3 Locations": the cities are only in the ad itself
        o.more = () => { if (Date.now() > STOP_AT) throw new Error('no time'); const i = JSON.parse(get_(api + j.externalPath)).jobPostingInfo || {}; o.location = [i.location].concat(i.additionalLocations || []).filter(Boolean).join('; ') || o.location; o.vague = false; return strip_(i.jobDescription); };
        return o;
      });
      jobs.partial = all.length < total;                                         // not everything was read, so nothing may be marked as closed
      return jobs;
    }
  }
};
const GERMAN_SITE = /arbeitnow\.com\//i;                                    // arbeitnow.ch and .co.uk list jobs in other countries
function readArbeitnow_() {
  const urls = [1, 2, 3].map(i => 'https://www.arbeitnow.com/api/job-board-api?page=' + i), pages = fetchAll_(urls);
  if (pages[urls[0]] === null) throw new Error('no answer');
  return urls.reduce((out, u) => { try { return out.concat((JSON.parse(pages[u]).data || []).filter(j => GERMAN_SITE.test(j.url)).map(j => { const o = job_('', '', j.company_name, j.title, j.location, j.url, j.created_at * 1000, strip_(j.description).replace(/Find (more )?(English Speaking )?Jobs in Germany on Arbeitnow/i, ''), j.remote); o.source = 'Arbeitnow'; return o; })); } catch (e) { return out; } }, []);
}
// Jobs from alert emails can be added to this tab. The script never opens LinkedIn or Indeed itself.
function readEmails_() {
  return rows_(tab_(EMAILS, EMAIL_HEAD)).filter(r => r[1] && r[2] && r[4]).map(r => {
    const link = String(r[4]).trim(), li = link.match(/linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[^\/?#]*-)?(\d+)/i), jk = link.match(/[?&]jk=([^&#]+)/i);
    const o = job_('', '', r[1], r[2], r[3], li ? 'https://www.linkedin.com/jobs/view/' + li[1] : jk ? link.split('?')[0] + '?jk=' + jk[1] : link.split('?')[0], r[0], '');
    o.source = 'Email';
    return o;
  });
}
function job_(type, slug, company, title, location, url, posted, text, remote) {
  const d = posted ? new Date(posted) : null, safe = s => String(s || '').trim().replace(/^[=+@-]+\s*/, '');   // a leading "=" would turn into a formula
  return { source: type + ':' + slug, company: safe(company), title: safe(title), location: safe(location), url: String(url || ''), posted: d && !isNaN(d) ? d : null, text: text || '', remote: !!remote };
}
const niceName_ = s => { const n = String(s).replace(/\.(com|ai|io|de)$/i, '').replace(/[-_]+/g, ' '); return /\d/.test(n) ? n : n.replace(/(^|\s)\S/g, m => m.toUpperCase()); };

/* ========== Look ========== */
const LOOK = { dark: '#111827', text: '#1f2937', soft: '#6b7280', line: '#e5e7eb', link: '#1d4ed8' };
const GREEN = ['#d1fae5', '#065f46'], BLUE = ['#dbeafe', '#1e40af'], GREY = ['#f3f4f6', '#4b5563'], YELLOW = ['#fef9c3', '#854d0e'], ORANGE = ['#ffedd5', '#9a3412'], RED = ['#fee2e2', '#991b1b'], PURPLE = ['#ede9fe', '#5b21b6'], FADED = ['#f9fafb', '#9ca3af'];

function makePretty(quick) {
  const jobs = tab_(JOBS, JOB_HEAD), comp = tab_(COMPANIES, COMPANY_HEAD), skip = tab_(SKIPPED, SKIP_HEAD), setTab = tab_(SETTINGS_TAB, SET_HEAD);
  base_(jobs, JOB_HEAD.length, '#059669', [100, 60, 125, 300, 115, 105, 200, 125, 65, 110, 220, 85, 85, 180, 60, 60]);
  const n = jobs.getLastRow() - 1, at = h => JOB_HEAD.indexOf(h) + 1;
  if (n > 0) {
    const col = h => jobs.getRange(2, at(h), n, 1);
    titles_(jobs, at('Title'), at('Link'), n);
    ['Posted', 'Found on'].forEach(h => col(h).setNumberFormat('d mmm yy').setFontColor(LOOK.soft));
    ['Priority', 'Points', 'Status', 'Applied before', 'German', 'Years asked', 'Posted', 'Found on'].forEach(h => col(h).setHorizontalAlignment('center'));
    col('Company').setFontWeight('bold'); col('Check first').setFontColor('#9a3412');
    col('Status').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(true).build());
    const all = jobs.getRange(2, 1, n, JOB_HEAD.length), s = '=$' + String.fromCharCode(64 + at('Status')) + '2="';
    jobs.setConditionalFormatRules([
      rule_('formula', s + 'Closed"', FADED, all), rule_('formula', s + 'Not for me"', FADED, all), rule_('is', 'Applied', GREEN, col('Status')),
      rule_('is', 'New', PURPLE, col('Status')), rule_('is', 'Interested', YELLOW, col('Status')),
      rule_('is', 'Look first', GREEN, col('Priority')), rule_('is', 'Worth a look', BLUE, col('Priority')), rule_('is', 'Stretch', GREY, col('Priority')),
      rule_('is', 'English at work', GREEN, col('German')), rule_('is', 'a plus', BLUE, col('German')), rule_('is', 'basic is enough', BLUE, col('German')), rule_('is', 'B1 asked', ORANGE, col('German')), rule_('is', 'mentioned', ORANGE, col('German')), rule_('is', 'unknown', ORANGE, col('German')), rule_('is', 'not mentioned', GREY, col('German')),
      rule_('has', 'limit', RED, col('Applied before')), rule_('has', 'x', YELLOW, col('Applied before')),
      rule_('has', 'Same as', RED, col('Check first')), rule_('has', 'Applied here', RED, col('Check first'))
    ]);
  }
  col_(jobs, at('Your skills in the ad')).setFontColor('#047857').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);   // keeps the rows low
  jobs.setFrozenColumns(4); jobs.hideColumns(at('Link'), 2);

  const now = tab_(TODAY, TODAY_HEAD), t = now.getLastRow() - 1, on = h => TODAY_HEAD.indexOf(h) + 1;
  base_(now, TODAY_HEAD.length, '#f59e0b', [100, 60, 130, 330, 110, 105, 270, 290, 85, 85, 60]);
  if (t > 0) {
    const c = h => now.getRange(2, on(h), t, 1), st = c('Status');
    titles_(now, on('Title'), on('Link'), t);
    ['Posted', 'Found on'].forEach(h => c(h).setNumberFormat('d mmm yy').setFontColor(LOOK.soft));
    ['Priority', 'Points', 'Status', 'Posted', 'Found on'].forEach(h => c(h).setHorizontalAlignment('center'));
    c('Company').setFontWeight('bold'); c('Watch out').setFontColor('#9a3412'); c('Why it fits').setFontColor('#047857');
    st.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(true).build());
    now.setConditionalFormatRules([rule_('is', 'Look first', GREEN, c('Priority')), rule_('is', 'Worth a look', BLUE, c('Priority')), rule_('is', 'Stretch', GREY, c('Priority')),
      rule_('is', 'Applied', GREEN, st), rule_('is', 'New', PURPLE, st), rule_('is', 'Interested', YELLOW, st), rule_('is', 'Not for me', FADED, st)]);
  }
  now.hideColumns(on('Link'));
  if (quick === true) return;                                               // the other tabs wait for the last round

  base_(comp, 4, '#2563eb', [400, 130, 400, 120]);
  const k = comp.getLastRow() - 1;
  if (k > 0) comp.setConditionalFormatRules([rule_('has', 'Problem', RED, comp.getRange(2, 3, k, 1)), rule_('has', 'open jobs', GREEN, comp.getRange(2, 3, k, 1)), rule_('has', 'Not read', GREY, comp.getRange(2, 3, k, 1))]);
  if (k > 0) comp.getRange(2, 4, k, 1).setNumberFormat('d mmm, HH:mm').setFontColor(LOOK.soft);

  const mail = tab_(EMAILS, EMAIL_HEAD), man = tab_(MANUAL, MANUAL_HEAD);
  base_(mail, EMAIL_HEAD.length, '#ea580c', [95, 180, 340, 140, 380, 120]);
  base_(man, 2, '#9ca3af', [220, 460]);

  base_(setTab, 3, '#7c3aed', [230, 200, 520]);
  if (setTab.getLastRow() > 1) { setTab.getRange(2, 2, setTab.getLastRow() - 1, 1).setBackground('#fef9c3').setFontWeight('bold'); setTab.getRange(2, 3, setTab.getLastRow() - 1, 1).setFontColor(LOOK.soft); }

  base_(skip, SKIP_HEAD.length, '#9ca3af', [75, 160, 380, 190, 60]);
  const m = skip.getLastRow() - 1;
  if (m > 0) { titles_(skip, 3, 5, m); skip.getRange(2, 1, m, 1).setNumberFormat('d mmm').setFontColor(LOOK.soft); }
  skip.hideColumns(5);
}
function base_(s, cols, color, widths) {
  const n = Math.max(s.getLastRow() - 1, 1);
  s.setTabColor(color); s.setHiddenGridlines(true); s.setFrozenRows(1);
  if (s.getMaxColumns() > cols) s.deleteColumns(cols + 1, s.getMaxColumns() - cols);
  widths.forEach((w, i) => s.setColumnWidth(i + 1, w));
  s.getRange(1, 1, 1, cols).setBackground(LOOK.dark).setFontColor('#ffffff').setFontWeight('bold').setFontFamily('Roboto').setFontSize(10).setVerticalAlignment('middle').setHorizontalAlignment('left').setWrap(true);
  s.setRowHeight(1, 38);
  s.getRange(2, 1, n, cols).setBackground('#ffffff').setFontColor(LOOK.text).setFontWeight('normal').setFontFamily('Roboto').setFontSize(10).setVerticalAlignment('middle').setHorizontalAlignment('left').setWrap(true)
    .setBorder(null, null, true, null, null, true, LOOK.line, SpreadsheetApp.BorderStyle.SOLID);
  s.setRowHeights(2, n, 34);
  if (!s.getFilter()) s.getRange(1, 1, s.getMaxRows(), cols).createFilter();
}
const col_ = (s, c) => s.getRange(2, c, Math.max(s.getLastRow() - 1, 1), 1);
function titles_(s, titleCol, linkCol, n) {
  const t = s.getRange(2, titleCol, n, 1).getValues(), l = s.getRange(2, linkCol, n, 1).getValues();
  const style = SpreadsheetApp.newTextStyle().setForegroundColor(LOOK.link).setUnderline(false).build();
  s.getRange(2, titleCol, n, 1).setRichTextValues(t.map((r, i) => {
    const b = SpreadsheetApp.newRichTextValue().setText(String(r[0] || '-'));
    if (/^https?:/.test(l[i][0])) b.setLinkUrl(String(l[i][0])).setTextStyle(style);
    return [b.build()];
  }));
}
function rule_(kind, value, colors, range) {
  const r = SpreadsheetApp.newConditionalFormatRule();
  if (kind === 'formula') r.whenFormulaSatisfied(value); else if (kind === 'has') r.whenTextContains(value); else r.whenTextEqualTo(value);
  return r.setBackground(colors[0]).setFontColor(colors[1]).setRanges([range]).build();
}

/* ========== Helpers ========== */
function settings_() {
  const v = {};
  rows_(tab_(SETTINGS_TAB, SET_HEAD)).forEach(r => v[String(r[0]).trim()] = r[1]);
  const get = i => { const x = v[SET_ROWS[i][0]]; return x === undefined || x === '' ? SET_ROWS[i][1] : x; };
  const yes = i => !/^(no|nein|false|n)$/i.test(String(get(i)).trim()), num = i => { const x = Number(get(i)); return isNaN(x) ? Number(SET_ROWS[i][1]) : x; };
  return { cities: String(get(0)).toLowerCase().split(/[,;]/).map(x => x.trim()).filter(String), remote: yes(1), interns: yes(2), maxYears: num(3), limit: num(4), maxAge: num(5), logTitles: yes(6) };
}
function get_(url, extra) {
  const r = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true, followRedirects: true }, extra || {}));
  if (r.getResponseCode() !== 200) throw new Error(r.getResponseCode() === 404 ? 'company not found' : 'error ' + r.getResponseCode());
  return r.getContentText('UTF-8');
}
// Loads many addresses at the same time. A page that fails becomes null, so one bad link can't stop the others.
const CODES = {};
function fetchAll_(urls) {
  const out = {}, ask = u => ({ url: u, muteHttpExceptions: true, followRedirects: true }), keep = (u, r) => { CODES[u] = r.getResponseCode(); out[u] = CODES[u] === 200 ? r.getContentText('UTF-8') : null; };
  if (!urls.length) return out;
  try { UrlFetchApp.fetchAll(urls.map(ask)).forEach((r, i) => keep(urls[i], r)); }
  catch (e) { urls.forEach(u => { try { keep(u, UrlFetchApp.fetch(u, { muteHttpExceptions: true, followRedirects: true })); } catch (e2) { out[u] = null; } }); }
  const again = urls.filter(u => CODES[u] === 429 || CODES[u] >= 500);        // asked too quickly: wait a moment and try once more
  if (again.length && Date.now() < STOP_AT) { Utilities.sleep(3000); try { UrlFetchApp.fetchAll(again.map(ask)).forEach((r, k) => keep(again[k], r)); } catch (e) { /* next time */ } }
  return out;
}
function strip_(html) {
  const named = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ndash: '–', mdash: '–', bull: '•', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', amp: '&' };
  const dec = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, c) => c[0] === '#' ? String.fromCharCode(/^#x/i.test(c) ? parseInt(c.slice(2), 16) : Number(c.slice(1))) : (named[c] || m));
  return dec(dec(String(html || ''))).replace(/<\/(p|li|h\d|div|ul|ol|strong)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
// Opens a tab, creates it if needed, and moves older layouts to the new column order without losing data
function tab_(name, head) {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(name);
  if (!s) { s = ss.insertSheet(name, ss.getSheets().length); s.getRange(1, 1, 1, head.length).setValues([head]); return s; }
  const width = Math.max(s.getLastColumn(), 1), old = s.getRange(1, 1, 1, width).getValues()[0].map(String);
  if (head.every((h, i) => old[i] === h)) return s;
  const rename = { 'Paste any job link from the company': COMPANY_HEAD[0], 'Company name or any job link': COMPANY_HEAD[0] }, map = old.map(h => name === COMPANIES && old.length === 2 && h === 'Last check' ? 'Result' : rename[h] || h);
  const data = s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, width).getValues() : [];
  const moved = data.map(r => head.map(h => { const i = map.indexOf(h); return i < 0 ? '' : r[i]; }));
  if (s.getFilter()) s.getFilter().remove();
  s.getRange(1, 1, s.getMaxRows(), s.getMaxColumns()).clearDataValidations().clearContent();
  if (s.getMaxColumns() < head.length) s.insertColumnsAfter(s.getMaxColumns(), head.length - s.getMaxColumns());
  s.showColumns(1, s.getMaxColumns());
  s.getRange(1, 1, 1, head.length).setValues([head]);
  if (moved.length) s.getRange(2, 1, moved.length, head.length).setValues(moved);
  return s;
}
function rows_(s) {
  if (s.getLastRow() < 2) return [];
  return s.getRange(2, 1, s.getLastRow() - 1, s.getLastColumn()).getValues().filter((r, i, a) => r.some(x => x !== '') || a.slice(i).some(q => q.some(x => x !== '')));
}
function writeAll_(s, head, rows) {
  if (s.getMaxRows() < rows.length + 1) s.insertRowsAfter(s.getMaxRows(), rows.length + 1 - s.getMaxRows());
  if (rows.length) s.getRange(2, 1, rows.length, head.length).setValues(rows);
  const extra = s.getLastRow() - 1 - rows.length;
  if (extra > 0) s.getRange(rows.length + 2, 1, extra, head.length).clearContent();
}
