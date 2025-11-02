const express = require('express');
const { createClient } = require('redis');
const { format, subDays } = require('date-fns');

// Create and configure Redis client
const client = createClient({
    url: process.env.REDIS_URL || 'redis://localhost:6379'
});

client.on('error', (err) => {
    console.log('Error ' + err);
});

// Connect to Redis
(async () => {
    await client.connect();
    console.log('Connected to Redis');
})();

// Create Express app
const app = express();

// Modern Express middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const store = async (site, url, res) => {
    if (!validateSite(site, res)) { return; }

    try {
        const reply = await client.get(site);
        if (null == reply) {
            await client.set(site, url);
            await client.set(toInfoKey(site), '0');
            res.send(site + ' now contains ' + url + '.\n');
        } else {
            res.sendStatus(409);
        }
    } catch (err) {
        console.error('Error in store:', err);
        res.sendStatus(500);
    }
};

const isInfoShortcut = (site) => {
    return '+' == site[site.length - 1];
};

const toInfoShortcut = (site) => {
    return isInfoShortcut(site) ? site : site + '+';
};

const toInfoKey = (site) => {
    const today = new Date();
    return site.replace('+', '') + '-' + format(today, 'd/M/yyyy');
};

const getKeysForGraph = (site) => {
    const keys = [];
    let date = new Date();

    for (let i = 0; i < 7; i++) {
        const key = site.replace('+', '') + '-' + format(date, 'd/M/yyyy');
        keys.push(key);
        date = subDays(date, 1);
    }

    return keys;
};

const buildGraphUrl = (keys, values) => {
    if (values[0] == null) values[0] = 0;
    let val = values[0];
    let data = keys[0].split('-').pop().split('/');
    let k = '|' + data[0] + '%2F' + data[1];

    for (let i = 1; i < values.length; i++) {
        if (values[i] != null) {
            val += ',' + values[i];
            data = keys[i].split('-')[1].split('/');
            k += '|' + data[0] + '%2F' + data[1];
        }
    }

    return 'http://chart.apis.google.com/chart?chxl=0:' + k + '&chxr=0,-3.333,100&chxt=x,y&chbh=23,15,10&chs=350x200&cht=bvs&chds=1.667,100&chd=t:' + val;
};

const showGraph = async (site, res) => {
    try {
        const keys = getKeysForGraph(site);
        const reply = await client.mGet(keys);
        const graphUrl = buildGraphUrl(keys, reply);
        res.redirect(301, graphUrl);
    } catch (err) {
        console.error('Error in showGraph:', err);
        res.sendStatus(500);
    }
};

const validateSite = (site, response) => {
    if (isInfoShortcut(site)) {
        response.status(400).send('Shortcut cannot end with plus sign (+)\n');
        return false;
    }
    return true;
};

const incrementAndRedirect = async (req, res) => {
    const site = req.params.site;

    try {
        await client.setNX(toInfoKey(site), '0');
        const reply = await client.get(site);

        if (isInfoShortcut(site)) {
            await showGraph(site, res);
        } else {
            await client.incr(toInfoKey(site));
            res.redirect(301, reply);
        }
    } catch (err) {
        console.error('Error in incrementAndRedirect:', err);
        res.sendStatus(500);
    }
};

const storeSiteFromParams = async (req, res) => {
    await store(req.params.site, req.body.siteurl, res);
};

app.post('/store/:site', storeSiteFromParams);

app.post('/', async (req, res) => {
    await store(req.body.site, req.body.siteurl, res);
});

app.put('/:site', storeSiteFromParams);
app.get('/:site', incrementAndRedirect);
app.get('/', (req, res) => {
    req.params.site = '';
    incrementAndRedirect(req, res);
});

app.listen(8000, () => {
    console.log('Server listening on port 8000');
});

// Graceful shutdown
process.on('SIGINT', async () => {
    await client.quit();
    process.exit(0);
});
