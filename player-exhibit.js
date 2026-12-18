/* Full-screen player photography and original, still court renders.
   A team change or a new uniform number invalidates a previously matched render. */
(() => {
  // Keep league IDs separate. The same numeric ID can be used in different sports.
  const court = new Map([
    ['NHL/2970615', ['23', 'Tom Wilson', '43', '#baff55', 'nhl-2970615']],
    ['NFL/4612826', ['24', 'Ladd McConkey', '15', '#baff55', 'nfl-4612826']],
    ['NFL/3138826', ['25', 'Fred Warner', '54', '#baff55', 'nfl-3138826']],
    ['NCAAB/4873209', ['150', 'Patrick Ngongba II', '21', '#baff55', 'ncaab-4873209']],
    ['NBA/4396993', ['11', 'Tyrese Haliburton', '0', '#ffc537']],
    ['NBA/6450', ['28', 'Kawhi Leonard', '2', '#ff3457']],
    ['NBA/3975', ['9', 'Stephen Curry', '30', '#ffc94b']],
    ['NBA/3112335', ['7', 'Nikola Jokic', '15', '#ffc643']],
    ['NBA/6606', ['22', 'Damian Lillard', '0', '#ff4153']],
    ['NBA/4431678', ['20', 'Tyrese Maxey', '0', '#ff4153']],
    ['NBA/4701230', ['1', 'Jalen Johnson', '1', '#ff4848']],
    ['NBA/3945274', ['13', 'Luka Doncic', '77', '#ffc040']],
    ['NBA/4065648', ['2', 'Jayson Tatum', '0', '#71ec95']],
    ['NBA/4278073', ['25', 'Shai Gilgeous-Alexander', '2', '#ff924e']],
    ['NBA/4594268', ['16', 'Anthony Edwards', '5', '#c1ed63']],
    ['NFL/4431452', ['17', 'Drake Maye', '10', '#ff5366']],
    ['NFL/3139477', ['12', 'Patrick Mahomes', '15', '#ffbf46']],
    ['NFL/3916387', ['33', 'Lamar Jackson', '8', '#cc9afe']],
    ['NFL/3117251', ['25', 'Christian McCaffrey', '23', '#ff6959']],
    ['NFL/3918298', ['2', 'Josh Allen', '17', '#ff6165']],
    ['NFL/4040715', ['21', 'Jalen Hurts', '1', '#6de2c6']],
    ['WNBA/4433403', ['5', 'Caitlin Clark', '22', '#ffc345']],
    ['WNBA/3149391', ['17', "A'ja Wilson", '22', '#ffd490']],
    ['WNBA/4433730', ['3', 'Paige Bueckers', '5', '#c4fe62']],
    ['NHL/3114778', ['1', 'David Pastrnak', '88', '#ffd54c']],
    ['NHL/3114', ['16', 'Sidney Crosby', '87', '#ffcc32']],
    ['NHL/3895074', ['6', 'Connor McDavid', '97', '#fe8c46']],
    ['NHL/3041969', ['17', 'Nathan MacKinnon', '29', '#ff7a9a']],
    ['NCAAB/5142731', ['2305', 'Tyran Stokes', '4', '#ff735d']],
    ['NCAAB/5142729', ['8', 'Jordan Smith Jr.', '23', '#ff586c']],
    ['NCAAB/5142722', ['12', 'Caleb Holt', '3', '#ff5759']],
    ['NBA/5104157', ['24', 'Victor Wembanyama', '1', '#c1f568', 'nba-5104157']],
    ['NBA/3934672', ['18', 'Jalen Brunson', '11', '#ff9649', 'nba-3934672']],
    ['NBA/4432166', ['8', 'Cade Cunningham', '2', '#ff5167', 'nba-4432166']],
    ['NBA/4432816', ['16', 'LaMelo Ball', '1', '#8ceb97', 'nba-4432816']],
    ['NBA/4433255', ['25', 'Chet Holmgren', '7', '#7fbbff', 'nba-4433255']],
    ['NBA/3136195', ['18', 'Karl-Anthony Towns', '32', '#ff9649', 'nba-3136195']],
    ['NBA/3078576', ['2', 'Derrick White', '9', '#8ceb97', 'nba-3078576']],
    ['NBA/4251', ['2', 'Paul George', '13', '#8ceb97', 'nba-4251']],
    ['WNBA/4433402', ['20', 'Angel Reese', '5', '#ff5167', 'wnba-4433402']],
    ['WNBA/4432831', ['5', 'Aliyah Boston', '7', '#7fbbff', 'wnba-4432831']],
    ['WNBA/3904577', ['3', 'Arike Ogunbowale', '24', '#c1f568', 'wnba-3904577']],
    ['WNBA/4065870', ['17', 'Jackie Young', '0', '#c1f568', 'wnba-4065870']],
    ['WNBA/4398674', ['20', 'Rhyne Howard', '10', '#ff5167', 'wnba-4398674']],
    ['WNBA/3142191', ['5', 'Kelsey Mitchell', '0', '#ff5167', 'wnba-3142191']],
    ['WNBA/4433790', ['3', 'Azzi Fudd', '35', '#8fbaff', 'wnba-4433790']],
    ['WNBA/2529122', ['17', 'Chelsea Gray', '12', '#c1f568', 'wnba-2529122']],
    ['NHL/4024123', ['21', 'Auston Matthews', '34', '#7fbbff', 'nhl-4024123']],
    ['NHL/4233563', ['17', 'Cale Makar', '8', '#ff5879', 'nhl-4233563']],
    ['NHL/3114727', ['6', 'Leon Draisaitl', '29', '#ff9649', 'nhl-3114727']],
    ['NHL/4712036', ['1', 'Jeremy Swayman', '1', '#ffcc51', 'nhl-4712036']],
    ['NHL/3124', ['16', 'Evgeni Malkin', '71', '#c1f568', 'nhl-3124']],
    ['NHL/3114736', ['21', 'William Nylander', '88', '#c1f568', 'nhl-3114736']],
    ['NHL/3539', ['16', 'Kris Letang', '58', '#c1f568', 'nhl-3539']],
    ['NHL/5160', ['21', 'John Tavares', '91', '#7fbbff', 'nhl-5160']],
    ['NBA/4277905', ['27', 'Trae Young', '3', '#c1f568', 'nba-4277905']],
    ['NBA/4066261', ['14', 'Bam Adebayo', '13', '#c1f568', 'nba-4066261']],
    ['NBA/3936299', ['7', 'Jamal Murray', '27', '#8fbaff', 'nba-3936299']],
    ['NBA/4433134', ['28', 'Scottie Barnes', '4', '#ff5167', 'nba-4433134']],
    ['NBA/4566434', ['19', 'Franz Wagner', '22', '#7fbbff', 'nba-4566434']],
    ['NBA/4432573', ['19', 'Paolo Banchero', '5', '#7fbbff', 'nba-4432573']],
    ['NBA/4395628', ['3', 'Zion Williamson', '1', '#8fbaff', 'nba-4395628']],
    ['NBA/3064514', ['17', 'Julius Randle', '30', '#c1f568', 'nba-3064514']],
    ['NBA/4683021', ['22', 'Deni Avdija', '8', '#ff5167', 'nba-4683021']],
    ['NBA/4066259', ['24', "De'Aaron Fox", '4', '#c1f568', 'nba-4066259']],
    ['NBA/4593803', ['25', 'Jalen Williams', '8', '#ff9649', 'nba-4593803']],
    ['NBA/4066457', ['13', 'Austin Reaves', '15', '#ffcc51', 'nba-4066457']],
    ['NFL/3043078', ['33', 'Derrick Henry', '22', '#c097ff', 'nfl-3043078']],
    ['NFL/4262921', ['16', 'Justin Jefferson', '18', '#c097ff', 'nfl-4262921']],
    ['NFL/3929630', ['21', 'Saquon Barkley', '26', '#8ceb97', 'nfl-3929630']],
    ['NFL/4047646', ['17', 'A.J. Brown', '1', '#8fbaff', 'nfl-4047646']],
    ['NFL/15847', ['12', 'Travis Kelce', '87', '#ff5167', 'nfl-15847']],
    ['NFL/4038941', ['24', 'Justin Herbert', '10', '#7fbbff', 'nfl-4038941']],
    ['NFL/4361741', ['25', 'Brock Purdy', '13', '#ffcc51', 'nfl-4361741']],
    ['NFL/3040151', ['25', 'George Kittle', '85', '#ffcc51', 'nfl-3040151']],
    ['NFL/3915511', ['4', 'Joe Burrow', '9', '#c1f568', 'nfl-3915511']],
    ['NFL/4241389', ['6', 'CeeDee Lamb', '88', '#c1f568', 'nfl-4241389']],
    ['NFL/4430807', ['1', 'Bijan Robinson', '7', '#ff5167', 'nfl-4430807']],
    ['NFL/4426515', ['14', 'Puka Nacua', '12', '#ffd54a', 'nfl-4426515']],
    ['NFL/4362628', ['4', "Ja'Marr Chase", '1', '#ff9649', 'nfl-4362628']],
    ['NFL/4047365', ['9', 'Josh Jacobs', '8', '#8ceb97', 'nfl-4047365']],
    ['NFL/4429795', ['8', 'Jahmyr Gibbs', '0', '#7fbbff', 'nfl-4429795']],
    ['NFL/4426348', ['28', 'Jayden Daniels', '5', '#ff5879', 'nfl-4426348']],
    ['NFL/4374302', ['8', 'Amon-Ra St. Brown', '14', '#c1f568', 'nfl-4374302']],
    ['NFL/4426338', ['7', 'Bo Nix', '10', '#ff9649', 'nfl-4426338']],
    ['NFL/4431611', ['3', 'Caleb Williams', '18', '#7fbbff', 'nfl-4431611']],
    ['NFL/4242335', ['11', 'Jonathan Taylor', '28', '#7fbbff', 'nfl-4242335']],
    ['NFL/4036378', ['9', 'Jordan Love', '10', '#8ceb97', 'nfl-4036378']],
    ['NFL/4432577', ['34', 'C.J. Stroud', '7', '#ff5167', 'nfl-4432577']],
    ['NFL/2577417', ['6', 'Dak Prescott', '4', '#7fbbff', 'nfl-2577417']],
    ['NFL/4430878', ['26', 'Jaxon Smith-Njigba', '11', '#8ceb97', 'nfl-4430878']],
    ['NHL/3101', ['23', 'Alex Ovechkin', '8', '#ff5167', 'nhl-3101']],
    ['NHL/5149125', ['4', 'Connor Bedard', '98', '#ff5167', 'nhl-5149125']],
    ['NHL/5206628', ['18', 'Macklin Celebrini', '71', '#66dfd4', 'nhl-5206628']],
    ['NHL/2563060', ['20', 'Nikita Kucherov', '86', '#7fbbff', 'nhl-2563060']],
    ['NHL/3942335', ['30', 'Kirill Kaprizov', '97', '#8ceb97', 'nhl-3942335']],
    ['NHL/4565222', ['11', 'Jack Hughes', '86', '#ff5167', 'nhl-4565222']],
    ['NHL/3151297', ['13', 'Igor Shesterkin', '31', '#7fbbff', 'nhl-3151297']],
    ['NHL/4320548', ['30', 'Quinn Hughes', '43', '#c1f568', 'nhl-4320548']],
    ['NHL/4024854', ['26', 'Matthew Tkachuk', '19', '#ff5167', 'nhl-4024854']],
    ['NHL/4319858', ['26', 'Brady Tkachuk', '8', '#c1f568', 'nhl-4319858']],
    ['NHL/4565236', ['10', 'Cole Caufield', '13', '#ff5167', 'nhl-4565236']],
    ['NHL/4233594', ['10', 'Nick Suzuki', '14', '#c1f568', 'nhl-4233594']],
    ['WNBA/4066533', ['9', 'Sabrina Ionescu', '20', '#c1f568', 'wnba-4066533']],
    ['WNBA/2998928', ['9', 'Breanna Stewart', '30', '#8ceb97', 'wnba-2998928']],
    ['WNBA/4433404', ['6', 'Cameron Brink', '22', '#ffcc51', 'wnba-4433404']],
    ['WNBA/4433405', ['19', 'Kamilla Cardoso', '10', '#7fbbff', 'wnba-4433405']],
    ['WNBA/3065570', ['11', 'Kelsey Plum', '0', '#c097ff', 'wnba-3065570']],
    ['WNBA/3917450', ['8', 'Napheesa Collier', '24', '#7fbbff', 'wnba-3917450']],
    ['WNBA/4398935', ['129689', 'Veronica Burton', '22', '#ffcc51', 'wnba-4398935']],
    ['WNBA/2490553', ['4', 'Brittney Griner', '42', '#ff5167', 'wnba-2490553']],
    ['WNBA/3906972', ['132052', 'Bridget Carleton', '6', '#ff5167', 'wnba-3906972']],
    ['WNBA/4420318', ['14', 'Ezi Magbegor', '13', '#8ceb97', 'wnba-4420318']],
    ['WNBA/3142327', ['131935', 'Kia Nurse', '11', '#7fbbff', 'wnba-3142327']],
    ['WNBA/4433524', ['16', 'Sonia Citron', '22', '#ff5167', 'wnba-4433524']],
    ['NCAAB/5041937', ['150', 'Cayden Boozer', '2', '#c1f568', 'ncaab-5041937']],
    ['NCAAB/4848637', ['96', 'Milan Momcilovic', '22', '#7fbbff', 'ncaab-4848637']],
    ['NCAAB/4895737', ['41', 'Solo Ball', '1', '#8fbaff', 'ncaab-4895737']],
    ['NCAAB/5238195', ['57', 'Boogie Fland', '0', '#7fbbff', 'ncaab-5238195']],
    ['NCAAB/4869764', ['130', 'Elliot Cadeau', '3', '#c1f568', 'ncaab-4869764']],
    ['NCAAB/4872740', ['127', 'Coen Carr', '55', '#8ceb97', 'ncaab-4872740']],
    ['NCAAB/5196916', ['41', 'Braylon Mullins', '24', '#c1f568', 'ncaab-5196916']],
    ['NCAAB/4711256', ['150', 'Caleb Foster', '1', '#7fbbff', 'ncaab-4711256']],
    ['NCAAB/4711255', ['127', 'Jeremy Fears Jr.', '1', '#c1f568', 'ncaab-4711255']],
    ['NCAAB/5080489', ['57', 'Thomas Haugh', '10', '#c1f568', 'ncaab-5080489']],
    ['NCAAB/5144479', ['2305', 'Taylen Kinney', '0', '#7fbbff', 'ncaab-5144479']],
    ['NCAAB/5044426', ['97', 'Flory Bidunga', '40', '#ff5167', 'ncaab-5044426']],
    ['UFC/yair-rodriguez', ['UFC', 'Yair Rodriguez', '', '#ff5167', 'ufc-yair-rodriguez']],
    ['UFC/steve-garcia', ['UFC', 'Steve Garcia', '', '#8fbaff', 'ufc-steve-garcia']],
    ['UFC/chris-curtis', ['UFC', 'Chris Curtis', '', '#c1f568', 'ufc-chris-curtis']],
    ['UFC/geoff-neal', ['UFC', 'Geoff Neal', '', '#c1f568', 'ufc-geoff-neal']],
    ['UFC/daniel-rodriguez', ['UFC', 'Daniel Rodriguez', '', '#8ceb97', 'ufc-daniel-rodriguez']],
    ['UFC/ryan-spann', ['UFC', 'Ryan Spann', '', '#ffcc51', 'ufc-ryan-spann']],
    ['UFC/kennedy-nzechukwu', ['UFC', 'Kennedy Nzechukwu', '', '#c1f568', 'ufc-kennedy-nzechukwu']],
    [
      'UFC/ignacio-bahamondes',
      ['UFC', 'Ignacio Bahamondes', '', '#ff5167', 'ufc-ignacio-bahamondes'],
    ],
    ['PFL/taylor-lapilus', ['PFL', 'Taylor Lapilus', '', '#8fbaff', 'pfl-taylor-lapilus']],
    ['PFL/mitch-mckee', ['PFL', 'Mitch McKee', '', '#ff5167', 'pfl-mitch-mckee']],
    ['PFL/vadim-nemkov', ['PFL', 'Vadim Nemkov', '', '#ffcc51', 'pfl-vadim-nemkov']],
    ['PFL/sergio-pettis', ['PFL', 'Sergio Pettis', '', '#c1f568', 'pfl-sergio-pettis']],
    ['PFL/fabian-edwards', ['PFL', 'Fabian Edwards', '', '#8ceb97', 'pfl-fabian-edwards']],
    ['PFL/denis-goltsov', ['PFL', 'Denis Goltsov', '', '#c1f568', 'pfl-denis-goltsov']],
    ['PFL/bryan-battle', ['PFL', 'Bryan Battle', '', '#ff5167', 'pfl-bryan-battle']],
    ['PFL/oleg-popov', ['PFL', 'Oleg Popov', '', '#8fbaff', 'pfl-oleg-popov']],
    ['NHL/3648002', ['37', 'Jack Eichel', '9', '#ffcc51', 'nhl-3648002']],
    ['NHL/4233875', ['9', 'Jason Robertson', '21', '#8ceb97', 'nhl-4233875']],
    ['NHL/3899952', ['28', 'Kyle Connor', '81', '#ff5167', 'nhl-3899952']],
    ['NHL/4024988', ['2', 'Tage Thompson', '72', '#ffcc51', 'nhl-4024988']],
    ['NHL/5149153', ['25', 'Leo Carlsson', '91', '#ff9649', 'nhl-5149153']],
    ['NHL/4697384', ['14', 'Tim Stutzle', '18', '#ff5167', 'nhl-4697384']],
    ['NHL/4587952', ['3', 'Dustin Wolf', '32', '#ff5167', 'nhl-4587952']],
    ['NHL/3904173', ['7', 'Sebastian Aho', '20', '#ff5167', 'nhl-3904173']],
    ['NHL/3899972', ['29', 'Zach Werenski', '8', '#7fbbff', 'nhl-3899972']],
    ['NHL/4697385', ['5', 'Lucas Raymond', '23', '#ff5167', 'nhl-4697385']],
    ['NHL/3891952', ['8', 'Artemi Panarin', '10', '#c1f568', 'nhl-3891952']],
    ['NHL/5291933', ['12', 'Matthew Schaefer', '48', '#ff9649', 'nhl-5291933']],
    ['NBA/5061575', ['30', 'Kon Knueppel', '7', '#66dfd4', 'nba-5061575']],
    ['NBA/4871145', ['4', 'Josh Giddey', '3', '#ff5167', 'nba-4871145']],
    ['NBA/4432158', ['5', 'Evan Mobley', '4', '#ff5167', 'nba-4432158']],
    ['NBA/4683688', ['6', 'Dereck Lively II', '2', '#8fbaff', 'nba-4683688']],
    ['NBA/4684740', ['10', 'Amen Thompson', '1', '#ff5167', 'nba-4684740']],
    ['NBA/4396907', ['12', 'Darius Garland', '10', '#c1f568', 'nba-4396907']],
    ['NBA/5041935', ['29', 'Cameron Boozer', '27', '#7fbbff', 'nba-5041935']],
    ['NBA/4395725', ['15', 'Tyler Herro', '11', '#8ceb97', 'nba-4395725']],
    ['NBA/4066383', ['21', 'Miles Bridges', '22', '#c097ff', 'nba-4066383']],
    ['NBA/3064440', ['23', 'Zach LaVine', '8', '#c1f568', 'nba-3064440']],
    ['NBA/4066336', ['26', 'Lauri Markkanen', '23', '#c097ff', 'nba-4066336']],
    ['NBA/4433621', ['8', 'Jalen Duren', '0', '#7fbbff', 'nba-4433621']],
    ['NFL/4361307', ['22', 'Trey McBride', '85', '#ff5167', 'nfl-4361307']],
    ['NFL/4685720', ['29', 'Bryce Young', '9', '#66dfd4', 'nfl-4685720']],
    ['NFL/4432762', ['5', 'Shedeur Sanders', '2', '#ff9649', 'nfl-4432762']],
    ['NFL/4360310', ['30', 'Trevor Lawrence', '16', '#66dfd4', 'nfl-4360310']],
    ['NFL/4432665', ['13', 'Brock Bowers', '89', '#c1f568', 'nfl-4432665']],
    ['NFL/4429160', ['15', "De'Von Achane", '28', '#53e8dc', 'nfl-4429160']],
    ['NFL/4361370', ['18', 'Chris Olave', '12', '#ffcc51', 'nfl-4361370']],
    ['NFL/4595348', ['19', 'Malik Nabers', '1', '#7fbbff', 'nfl-4595348']],
    ['NFL/4569618', ['20', 'Garrett Wilson', '5', '#8ceb97', 'nfl-4569618']],
    ['NFL/4047650', ['23', 'DK Metcalf', '4', '#ffcc51', 'nfl-4047650']],
    ['NFL/3052587', ['27', 'Baker Mayfield', '6', '#ff5167', 'nfl-3052587']],
    ['NFL/4688380', ['10', 'Cam Ward', '1', '#7fbbff', 'nfl-4688380']],
    ['NHL/4781552', ['124292', 'Matty Beniers', '10', '#8fbaff', 'nhl-4781552']],
    ['NHL/4233637', ['19', 'Robert Thomas', '18', '#7fbbff', 'nhl-4233637']],
    ['NHL/4233566', ['22', 'Elias Pettersson', '40', '#7fbbff', 'nhl-4233566']],
    ['NHL/4024857', ['129764', 'Clayton Keller', '9', '#7fbbff', 'nhl-4024857']],
    ['NHL/5436', ['27', 'Roman Josi', '59', '#ffd54a', 'nhl-5436']],
    ['NHL/5149170', ['15', 'Matvei Michkov', '39', '#ff9649', 'nhl-5149170']],
    ['NHL/3899937', ['37', 'Mitch Marner', '93', '#ffcc51', 'nhl-3899937']],
    ['NHL/3899938', ['9', 'Mikko Rantanen', '96', '#8ceb97', 'nhl-3899938']],
    ['NHL/3852', ['26', 'Brad Marchand', '63', '#ff5167', 'nhl-3852']],
    ['NHL/3151981', ['12', 'Ilya Sorokin', '30', '#c1f568', 'nhl-3151981']],
    ['NHL/2976847', ['20', 'Andrei Vasilevskiy', '88', '#7fbbff', 'nhl-2976847']],
    ['NHL/4197146', ['13', 'Adam Fox', '23', '#7fbbff', 'nhl-4197146']],
    ['NBA/3059318', ['20', "Joel Embiid", '21', '#baff55', 'nba-3059318']],
    ['NBA/3908809', ['5', "Donovan Mitchell", '45', '#baff55', 'nba-3908809']],
    ['NBA/3202', ['10', "Kevin Durant", '7', '#baff55', 'nba-3202']],
    ['NBA/5041939', ['6', "Cooper Flagg", '32', '#baff55', 'nba-5041939']],
    ['NFL/4429615', ['33', "Zay Flowers", '4', '#baff55', 'nfl-4429615']],
    ['NFL/3916655', ['13', "Maxx Crosby", '98', '#baff55', 'nfl-3916655']],
    ['NFL/4379399', ['2', "James Cook III", '4', '#baff55', 'nfl-4379399']],
    ['NFL/3045282', ['23', "T.J. Watt", '90', '#baff55', 'nfl-3045282']],
    ['NHL/3988803', ['1', "Charlie McAvoy", '73', '#baff55', 'nhl-3988803']],
    ['NHL/4294163', ['2', "Rasmus Dahlin", '26', '#baff55', 'nhl-4294163']],
    ['NHL/3151187', ['20', "Brayden Point", '21', '#baff55', 'nhl-3151187']],
    ['NHL/3114722', ['26', "Sam Reinhart", '13', '#baff55', 'nhl-3114722']],
    ['NCAAB/5103630', ['150', "John Blackwell", '13', '#baff55', 'ncaab-5103630']],
    ['NCAAB/5054083', ['41', "Silas Demary Jr.", '5', '#baff55', 'ncaab-5054083']],
    ['NCAAB/5101849', ['96', "Malachi Moreno", '24', '#baff55', 'ncaab-5101849']],
    ['NCAAB/4897438', ['2305', "Trey Kaufman-Renn", '9', '#baff55', 'ncaab-4897438']],
  ]);
  const sports = {
    NBA: 'basketball/nba',
    WNBA: 'basketball/wnba',
    NFL: 'football/nfl',
    NHL: 'hockey/nhl',
    NCAAB: 'basketball/mens-college-basketball',
  };
  const cache = new Map();
  const norm = (v) =>
    String(v || '')
      .normalize('NFD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const rosters = new Map();
  function lookup(url) {
    if (!rosters.has(url)) {
      rosters.set(
        url,
        fetch(url, { signal: AbortSignal.timeout(8000) })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      );
    }
    return rosters.get(url);
  }
  const safeColor = (value) => (/^[0-9a-f]{6}$/i.test(value) ? '#' + value : null);
  const number = (value) => (/^\d{1,3}$/.test(String(value ?? '')) ? String(value) : '');
  async function details(league, team, p) {
    const base = {
      color: safeColor(team.color),
      accent: safeColor(team.alternateColor),
      number: number(p.jersey),
      name: p.lastName || p.displayName,
      team: team.shortDisplayName || team.displayName,
      abbr: team.abbreviation || league,
    };
    if (!sports[league] || !/^\d+$/.test(team.id) || !p.id) return base;
    if (base.color && base.accent && base.number) return base;
    const url =
      'https://site.api.espn.com/apis/site/v2/sports/' + sports[league] + '/teams/' + team.id;
    const matches = (remote) =>
      String(remote?.id) === String(team.id) && norm(remote.displayName) === norm(team.displayName);
    const [data, style] = await Promise.all([
      base.number ? null : lookup(url + '/roster'),
      base.color && base.accent ? null : lookup(url),
    ]);
    if (matches(style?.team)) {
      base.color = safeColor(style.team.color) || base.color;
      base.accent = safeColor(style.team.alternateColor) || base.accent;
    }
    if (!matches(data?.team)) return base;
    const entries = (data.athletes || [])
      .flatMap((x) => x.items || [x])
      .filter((x) => String(x.id) === String(p.id) && norm(x.displayName) === norm(p.displayName));
    const entry = entries.length === 1 ? entries[0] : null;
    return {
      ...base,
      color: safeColor(data.team.color) || base.color,
      number: number(entry?.jersey),
      name: entry?.lastName || base.name,
      headshot: entry?.headshot?.href,
      rosterMismatch: Array.isArray(data.athletes) && data.athletes.length > 0 && !entry,
    };
  }
  function renderFor(league, t, p, number = p.jersey) {
    const entry = court.get(league + '/' + p.id);
    return entry &&
      String(t?.id) === entry[0] &&
      norm(p.displayName) === norm(entry[1]) &&
      (number == null || number === '' || String(number) === entry[2])
      ? entry
      : null;
  }
  // ESPN's overview includes articles on other people. Require the same player
  // and team IDs, an exact photo label, and a vertical photo from the ESPN CDN.
  function editorial(data, t, p) {
    for (const story of Array.isArray(data?.news) ? data.news : []) {
      const tags = Array.isArray(story.categories) ? story.categories : [];
      if (
        !tags.some(
          (x) =>
            x.type === 'athlete' &&
            String(x.athleteId) === String(p.id) &&
            norm(x.description) === norm(p.displayName),
        )
      )
        continue;
      if (!tags.some((x) => x.type === 'team' && String(x.team?.id) === String(t.id))) continue;
      const stamp = Date.parse(story.published);
      if (!Number.isFinite(stamp) || stamp > Date.now() || Date.now() - stamp > 100 * 86400000)
        continue;
      for (const image of story.images || []) {
        const same = (x) =>
          norm((x.name || '').replace(/\s*\[\d+x\d+\]\s*$/i, '')) === norm(p.displayName);
        if (!same(image)) continue;
        const shot = [image, ...(image.peers || [])].find(
          (x) =>
            same(x) &&
            x.height > x.width &&
            x.width >= 480 &&
            /^https:\/\/a\.espncdn\.com\/photo\/[\w/.-]+\.jpe?g$/i.test(x.url),
        );
        if (shot) return shot.url;
      }
    }
    return null;
  }
  async function findPhoto(league, t, p) {
    if (!sports[league] || !/^\d+$/.test(p.id)) return null;
    const key = league + '/' + t.id + '/' + p.id;
    if (!cache.has(key)) {
      const url =
        'https://site.web.api.espn.com/apis/common/v3/sports/' +
        sports[league] +
        '/athletes/' +
        p.id +
        '/overview';
      cache.set(
        key,
        fetch(url, { signal: AbortSignal.timeout(7500) })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => editorial(json, t, p))
          .catch(() => null),
      );
      if (cache.size > 24) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  function el(tag, cls, text = '') {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  }
  function accent(hex) {
    if (!/^#?[a-f0-9]{6}$/i.test(hex)) return '#baff55';
    const num = parseInt(hex.replace('#', ''), 16);
    const c = [num >> 16, (num >> 8) & 255, num & 255];
    const peak = Math.max(...c);
    if (peak < 48) return '#d2fb90';
    return 'rgb(' + c.map((v) => Math.round(60 + (v * 195) / peak)).join(',') + ')';
  }
  function exhibit(host, league, t, p, meta, photoOnly = false) {
    const identity = photoOnly ? null : renderFor(league, t, p);
    const team = t.displayName;
    const combat = league === 'UFC' || league === 'PFL';
    const name = p.displayName;
    const scene = el('div', 'court-scene');
    scene.dataset.media = 'team';
    const venue = { NFL: 'field', NHL: 'ice', UFC: 'cage', PFL: 'cage' }[league] || 'court';
    scene.dataset.venue = venue;
    host.dataset.venue = venue;
    const media = el('div', 'court-media');
    const logo = t.logos?.[0]?.href;
    const mark = el('img', 'court-mark');
    mark.alt = '';
    if (logo) {
      mark.src = logo;
      mark.onerror = () => mark.remove();
    } else mark.hidden = true;
    const crest = el('div', 'court-crest');
    crest.append(mark, el('span', 'court-league', league));
    const jersey = el('div', 'court-number');
    const position = el('div', 'court-position', p.position?.abbreviation || '');
    const number = el('span', '');
    jersey.append(number, position);
    const word = el('div', 'court-identity');
    const heading = el('h2', 'court-name');
    heading.setAttribute('aria-label', name);
    const parts = name.split(/\s+/);
    const tail = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(parts.at(-1)) ? 2 : 1;
    const last = parts.splice(Math.max(0, parts.length - tail)).join(' ');
    const first = el('span', 'court-first', parts.join(' '));
    const surname = el('span', 'court-last', last);
    heading.append(first, document.createTextNode(' '), surname);
    word.append(el('div', 'court-team', team), heading);
    const credit = el('small', 'court-source', identity ? 'Loading render…' : 'Photo unavailable');
    if (combat) scene.classList.add('combat-scene');
    const expand = el('button', 'court-expand', '⛶');
    expand.type = 'button';
    expand.setAttribute('aria-label', 'Full screen player view');
    const dialog = el('dialog', 'court-full');
    dialog.setAttribute('aria-label', name + ' · ' + team);
    const close = el('button', 'court-close', 'Close ×');
    close.type = 'button';
    close.onclick = () => dialog.close();
    dialog.append(close);
    let activeImage = null;
    expand.hidden = true;
    expand.onclick = () => {
      if (!activeImage) return;
      const photo = activeImage.cloneNode(true);
      const caption = el('div', 'court-caption');
      caption.append(el('b', '', name), el('span', '', team + ' · ' + credit.textContent));
      dialog.replaceChildren(photo, caption, close);
      dialog.showModal();
      close.focus({ preventScroll: true });
    };
    scene.append(media, crest, jersey, word, credit, expand);
    host.append(scene, dialog);
    function setMeta(m) {
      const custom = m?.rosterMismatch ? null : renderFor(league, t, p, m?.number);
      const value = m?.rosterMismatch ? '' : m?.number || String(p.jersey ?? '') || custom?.[2];
      number.textContent = /^\d{1,3}$/.test(String(value ?? '')) ? String(value) : '';
      number.hidden = !number.textContent;
      const color = custom?.[3] || accent(m?.color || t.color);
      host.style.setProperty('--club', color);
      if (m?.color) host.style.setProperty('--club-deep', m.color);
    }
    setMeta();
    function fit() {
      for (const line of [first, surname]) {
        if (!line.offsetWidth) continue;
        const ratio = Math.min(1, word.clientWidth / line.offsetWidth);
        line.style.transform = 'skewX(-7deg) scaleX(' + ratio + ')';
      }
    }
    const sizing = new ResizeObserver(fit);
    sizing.observe(word);
    fit();
    const dispose = () => {
      sizing.disconnect();
      if (dialog.open) dialog.close();
    };
    const show = (url, kind, label, priority) => {
      if (!url) return;
      const img = el('img', 'court-image');
      img.alt = name + ' · ' + label;
      img.decoding = 'async';
      img.onload = () => {
        if (!scene.isConnected || priority < Number(media.dataset.priority || 0)) return;
        if (kind === 'render' && !renderAllowed) return;
        media.dataset.priority = String(priority);
        if (kind === 'render' && img.naturalHeight > img.naturalWidth * 1.8)
          scene.dataset.narrow = 'true';
        media.replaceChildren(img);
        activeImage = img;
        scene.dataset.media = kind;
        credit.textContent = label;
        expand.hidden = false;
      };
      img.onerror = () => {
        if (kind === 'render' && scene.isConnected && renderAllowed) {
          credit.textContent = 'Photo unavailable';
          fallback();
        }
      };
      img.src = url;
    };
    let renderAllowed = !!identity,
      requested = false;
    async function requestPhoto() {
      if (requested) return;
      requested = true;
      const url = await findPhoto(league, t, p);
      if (scene.isConnected) show(url, 'action', 'ESPN photo', 2);
    }
    function fallback() {
      if (logo) show(logo, 'team', 'Team logo', 0);
      if (combat) {
        if (p.body && /^https:\/\/(?:[\w.-]+\.)?(?:ufc\.com|amazonaws\.com)\//.test(p.body))
          show(p.body, 'fighter', league + ' photo', 3);
        return;
      }
      const src = p.headshot?.href;
      if (src && (!p.headshot.alt || norm(p.headshot.alt) === norm(name)))
        show(src, 'portrait', 'Roster photo', 1);
      requestPhoto();
    }
    if (identity)
      show('./assets/court/' + (identity[4] || p.id) + '.webp', 'render', 'AI render', 3);
    else fallback();
    meta
      ?.then((m) => {
        if (!m || !scene.isConnected) return;
        setMeta(m);
        if (!m.rosterMismatch && m.headshot && m.headshot !== p.headshot?.href && !identity)
          show(m.headshot, 'portrait', 'Roster photo', 1);
        if (identity && (m.rosterMismatch || !renderFor(league, t, p, m.number))) {
          renderAllowed = false;
          if (scene.dataset.media === 'render') {
            if (dialog.open) dialog.close();
            delete scene.dataset.narrow;
            media.replaceChildren();
            activeImage = null;
            expand.hidden = true;
            scene.dataset.media = 'team';
            media.dataset.priority = '0';
            credit.textContent = 'Photo unavailable';
          }
          fallback();
        }
      })
      .catch(() => {});
    return dispose;
  }
  window.KSLPlayerExhibit = exhibit;
  exhibit.metadata = details;
  window.KSLPlayerExhibit.featured = (league, t, p) => !!renderFor(league, t, p);
  window.KSLPlayerExhibit.editorial = editorial;
})();
