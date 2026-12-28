import t from "ava";
import fs from "fs-extra";
import path from "path";

const domainsPath = path.resolve("domains");
const files = fs.readdirSync(domainsPath).filter((file) => file.endsWith(".json"));

const domainCache = {};

function getDomainData(subdomain) {
    if (domainCache[subdomain]) {
        return domainCache[subdomain];
    }

    try {
        const data = fs.readJsonSync(path.join(domainsPath, `${subdomain}.json`));
        domainCache[subdomain] = data; // Cache the domain data
        return data;
    } catch (error) {
        throw new Error(`Failed to read JSON for ${subdomain}: ${error.message}`);
    }
}

t("Nested subdomains should not exist without a parent subdomain", (t) => {
    files.forEach((file) => {
        const subdomain = file.replace(/\\.json$/, "");
        const parts = subdomain.split(".");

        for (let i = 1; i < parts.length; i++) {
            const parent = parts.slice(i).join(".");
            if (parent.startsWith("_")) continue;

            t.true(files.includes(`${parent}.json`), `${file}: Parent subdomain "${parent}" does not exist`);
        }
    });
});

t("Nested subdomains should not exist if any parent subdomain has NS records", (t) => {
    files.forEach((file) => {
        const subdomain = file.replace(/\\.json$/, "");
        const parts = subdomain.split(".");

        for (let i = 1; i < parts.length; i++) {
            const parent = parts.slice(i).join(".");
            if (parent.startsWith("_") || !files.includes(`${parent}.json`)) continue;
            const parentData = getDomainData(parent);

            t.true(!parentData.records.NS, `${file}: Parent subdomain "${parent}" has NS records`);
        }
    });
});

t("Nested subdomains should be owned by their immediate parent subdomain's owner", (t) => {
    files.forEach((file) => {
        const subdomain = file.replace(/\\.json$/, "");
        const parts = subdomain.split(".");

        if (parts.length < 2) return;

        // Remove only the leftmost label to identify the immediate parent.
        // Comparing against the root alone can miss an ownership mismatch
        // between an intermediate parent and its child.
        const parentDomain = parts.slice(1).join(".");
        if (parentDomain.startsWith("_") || !files.includes(`${parentDomain}.json`)) return;

        const data = getDomainData(subdomain);
        const parentData = getDomainData(parentDomain);

        t.true(
            data.owner.username.toLowerCase() === parentData.owner.username.toLowerCase(),
            `${file}: Owner does not match immediate parent subdomain "${parentDomain}"`
        );
    });
});

t("Users are limited to one single character subdomain", (t) => {
    const results = [];

    files.forEach((file) => {
        const subdomain = file.replace(/\\.json$/, "");
        const data = getDomainData(subdomain);

        if (subdomain.length === 1 && data.owner.username.toLowerCase() !== "is-a-dev") {
            results.push({
                subdomain,
                owner: data.owner.username.toLowerCase()
            });
        }
    });

    const duplicates = results.filter((result) => results.filter((r) => r.owner === result.owner).length > 1);
    const output = duplicates.reduce((acc, curr) => {
        if (!acc[curr.owner]) {
            acc[curr.owner] = [];
        }

        acc[curr.owner].push(`${curr.subdomain}.is-a.dev`);
        return acc;
    }, {});

    t.is(
        duplicates.length,
        0,
        Object.keys(output)
            .map((owner) => `${owner} - ${output[owner].join(", ")}`)
            .join("\\n")
    );

    t.pass();
});
