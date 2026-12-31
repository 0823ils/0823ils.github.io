/*
 * 復元ポイント — TurboWarp (scratch-gui) の復元ポイントを、React を使わない形に移したもの。
 * Copyright (c) Thomas Weber (GarboMuffin) and TurboWarp contributors
 * 元のソース: https://github.com/TurboWarp/scratch-gui (1d25ab0) — GNU GPL v3.0  https://www.gnu.org/licenses/gpl-3.0.html
 *   src/lib/tw-restore-point-api.js, src/containers/tw-restore-point-manager.jsx, src/components/tw-restore-point-modal/*,
 *   src/lib/tw-bytes-utils.js, src/lib/tw-base64-utils.js, 日本語は src/lib/tw-translations
 * 変えた所 (2026-12-30): React をなくした / 保存する中身をこのサイトのSB3保存にそろえた / 前の「自動保存」からの引っ越し /
 *   画面を閉じる・裏に回す時にも作る / 保存せずに閉じた時に、次に開いた時に続きを出す
 * このファイルも GNU GPL v3.0 で配布する。
 */
(function () {
'use strict';
const vmNow = () => window.__scaf && window.__scaf.vm;

const base64ToArrayBuffer = base64 => {
    if (typeof Uint8Array.fromBase64 === 'function') {
        return Uint8Array.fromBase64(base64).buffer;
    }
    const binaryString = atob(base64);
    const len = binaryString.length;
    const array = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        array[i] = binaryString.charCodeAt(i);
    }
    return array.buffer;
};

const formatBytes = bytes => {
    if (bytes < 1000 * 1000) {
        return `${(bytes / 1000).toFixed(2)}KB`;
    }
    return `${(bytes / 1000 / 1000).toFixed(2)}MB`;
};

/* ========== src/lib/tw-restore-point-api.js ========== */
const TYPE_AUTOMATIC = 0;
const TYPE_MANUAL = 1;

/**
 * @typedef {0|1} MetadataType
 */

/**
 * @typedef Metadata
 * @property {string} title
 * @property {number} created Unix seconds
 * @property {Type} type
 * @property {number} projectSize JSON size in bytes
 * @property {number} thumbnailSize Thumbnail size in bytes
 * @property {number} thumbnailWidth
 * @property {number} thumbnailHeight
 * @property {Record<string, number>} assets maps md5exts to size in bytes
 */

const DATABASE_NAME = 'TW_RestorePoints';
const DATABASE_VERSION = 2;
const METADATA_STORE = 'meta';
const PROJECT_STORE = 'projects';
const ASSET_STORE = 'assets';
const THUMBNAIL_STORE = 'thumbnails';
const ALL_STORES = [METADATA_STORE, PROJECT_STORE, ASSET_STORE, THUMBNAIL_STORE];

/** @type {IDBDatabase|null} */
let _cachedDB = null;

/**
 * @returns {Promise<IDBDatabase>} IDB database with all stores created.
 */
const openDB = () => {
    if (_cachedDB) {
        return Promise.resolve(_cachedDB);
    }

    if (typeof indexedDB === 'undefined') {
        return Promise.resolve(null);
    }

    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

        request.onupgradeneeded = () => {
            const db = request.result;
            db.createObjectStore(METADATA_STORE, {
                autoIncrement: true
            });
            db.createObjectStore(PROJECT_STORE);
            db.createObjectStore(ASSET_STORE);
            db.createObjectStore(THUMBNAIL_STORE);
        };

        request.onsuccess = () => {
            _cachedDB = request.result;
            _cachedDB.onclose = () => {
                _cachedDB = null;
            };
            resolve(request.result);
        };

        request.onerror = () => {
            reject(new Error(`Could not open database: ${request.error}`));
        };
    });
};

/**
 * Converts a possibly unknown or corrupted object to a known-good metadata object.
 * @param {Partial<Metadata>} obj Unknown object
 * @returns {Metadata} Metadata object with ID
 */
const parseMetadata = obj => {
    // Must not throw -- always return the most salvageable object possible.
    if (!obj || typeof obj !== 'object') {
        obj = {};
    }

    obj.title = typeof obj.title === 'string' ? obj.title : '?';
    obj.created = typeof obj.created === 'number' ? obj.created : 0;
    obj.type = [TYPE_AUTOMATIC, TYPE_MANUAL].includes(obj.type) ? obj.type : TYPE_MANUAL;

    obj.thumbnailSize = typeof obj.thumbnailSize === 'number' ? obj.thumbnailSize : 0;
    obj.projectSize = typeof obj.projectSize === 'number' ? obj.projectSize : 0;

    obj.thumbnailWidth = typeof obj.thumbnailWidth === 'number' ? obj.thumbnailWidth : 480;
    obj.thumbnailHeight = typeof obj.thumbnailHeight === 'number' ? obj.thumbnailHeight : 360;

    obj.assets = (obj.assets && typeof obj.assets === 'object') ? obj.assets : {};
    for (const [asestId, size] of Object.entries(obj.assets)) {
        if (typeof size !== 'number') {
            delete obj.assets[asestId];
        }
    }

    return obj;
};

/**
 * @param {IDBObjectStore} objectStore IDB object store
 * @param {Set<IDBValidKey>} keysToKeep IDB keys that should continue to exist. Type sensitive.
 * @returns {Promise<void>} Resolves when unused items have been deleted
 */
const deleteUnknownKeys = (objectStore, keysToKeep) => new Promise(resolve => {
    const keysRequest = objectStore.getAllKeys();
    keysRequest.onsuccess = async () => {
        const allKeys = keysRequest.result;

        for (const key of allKeys) {
            if (!keysToKeep.has(key)) {
                await new Promise(innerResolve => {
                    const deleteRequest = objectStore.delete(key);
                    deleteRequest.onsuccess = () => {
                        innerResolve();
                    };
                });
            }
        }

        resolve();
    };
});

/**
 * @param {IDBTransaction} transaction readwrite transaction with access to all stores
 * @returns {Promise<void>} Resolves when data has finished being removed.
 */
const removeExtraneousData = transaction => new Promise(resolve => {
    const metadataStore = transaction.objectStore(METADATA_STORE);
    const projectStore = transaction.objectStore(PROJECT_STORE);
    const assetStore = transaction.objectStore(ASSET_STORE);
    const thumbnailStore = transaction.objectStore(THUMBNAIL_STORE);

    const requiredProjects = new Set();
    const requiredAssetIDs = new Set();

    const request = metadataStore.openCursor();
    request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
            requiredProjects.add(cursor.key);
            const metadata = parseMetadata(cursor.value);
            for (const assetId of Object.keys(metadata.assets)) {
                requiredAssetIDs.add(assetId);
            }
            cursor.continue();
        } else {
            // errors will abort the transaction
            deleteUnknownKeys(projectStore, requiredProjects)
                .then(() => deleteUnknownKeys(assetStore, requiredAssetIDs))
                .then(() => deleteUnknownKeys(thumbnailStore, requiredProjects))
                .then(() => resolve());
        }
    };
});

/**
 * @returns {Promise<void>} Resolves when extraneous restore points have been removed.
 */
const removeExtraneousRestorePoints = () => openDB().then(db => new Promise((resolveTransaction, rejectTransaction) => {
    const transaction = db.transaction(ALL_STORES, 'readwrite');
    transaction.oncomplete = () => {
        resolveTransaction();
    };
    transaction.onabort = () => {
        rejectTransaction(new Error(`Removing extraneous: ${transaction.error}`));
    };

    // Figuring out which restore points to keep and which to remove is non-trivial.
    // We want to keep the most recent restore points for obvious reasons, but we also want to keep some old ones
    // around too in case the project got really screwed up recently, but the user didn't notice.
    // Additionally, if the user switches from editing one project to editing another for a while, we don't want
    // to delete all of the restore points for the old project.

    // Our approach is to put each restore point into a group based on project title, and then further divide into
    // subgroups based on when the restore point was created.

    /**
     * @typedef GroupMetadata
     * @property {number} total Number of non-deleted restore point from this group
     * @property {Map<number, SubgroupMetadata>} subgroups Restore points per subgroup
     */

    /**
     * @typedef SubgroupMetadata
     * @property {number} total Number of non-deleted restore point from this subgroup
     * @property {number} index Number of subgroups for this project that are newer than this one
     */

    /** @type {Map<string, GroupMetadata>} */
    const groups = new Map();
    let total = 0;

    const SUBGROUP_PERIOD_SECONDS = 60 * 60;
    const timeToSubgroup = unixSeconds => Math.floor(unixSeconds / SUBGROUP_PERIOD_SECONDS);

    // Each successive subgroup's limit is 1 less than the previous, but always at least 1
    const MAX_FOR_FIRST_SUBGROUP = 4;
    // n + (n - 1) + (n - 2) + ... + 1 = (n + 1) * n / 2
    // Add a bit more on top to help old restore points stay around
    const MAX_PER_GROUP = ((MAX_FOR_FIRST_SUBGROUP + 1) * MAX_FOR_FIRST_SUBGROUP / 2) + 2;
    const MAX_TOTAL = MAX_PER_GROUP * 2;

    /**
     * @param {Metadata} metadata Restore point metadata
     * @returns {boolean} True if the restore point should be deleted
     */
    const shouldDelete = metadata => {
        // Manual restore points are never automatically deleted and do not count against any limits
        if (metadata.type !== TYPE_AUTOMATIC) {
            return false;
        }

        if (total >= MAX_TOTAL) {
            return true;
        }

        if (!groups.has(metadata.title)) {
            groups.set(metadata.title, {
                total: 0,
                subgroups: new Map()
            });
        }
        const groupMetadata = groups.get(metadata.title);

        if (groupMetadata.total >= MAX_PER_GROUP) {
            return true;
        }

        const subgroup = timeToSubgroup(metadata.created);
        if (!groupMetadata.subgroups.has(subgroup)) {
            groupMetadata.subgroups.set(subgroup, {
                total: 0,
                index: groupMetadata.subgroups.size
            });
        }
        const subgroupMetadata = groupMetadata.subgroups.get(subgroup);

        const subgroupMax = Math.max(1, MAX_FOR_FIRST_SUBGROUP - subgroupMetadata.index);
        if (subgroupMetadata.total >= subgroupMax) {
            return true;
        }

        // If we get here, we're keeping the restore point.
        total++;
        groupMetadata.total++;
        subgroupMetadata.total++;
        return false;
    };

    const metadataStore = transaction.objectStore(METADATA_STORE);
    const getRequest = metadataStore.openCursor(null, 'prev');
    getRequest.onsuccess = () => {
        const cursor = getRequest.result;
        if (cursor) {
            const metadata = parseMetadata(cursor.value);
            if (shouldDelete(metadata)) {
                cursor.delete();
            }
            cursor.continue();
        } else {
            removeExtraneousData(transaction);
        }
    };
}));

/**
 * @param {VirtualMachine} vm scratch-vm instance
 * @returns {Promise<{type: string; data: ArrayBuffer;}>} Thumbnail data
 */
const generateThumbnail = (vm, now) => new Promise(resolve => {
    // Piggyback off of the next draw if we can, otherwise just force it to render
    const drawTimeout = setTimeout(() => {
        vm.renderer.draw();
    }, 100);
    // 画面(WebGL)が止まっている時は、絵なしで保存する (BoostFrog)
    const giveUp = setTimeout(() => {
        clearTimeout(drawTimeout);
        resolve({type: 'image/png', data: new ArrayBuffer(0)});
    }, 3000);

    vm.renderer.requestSnapshot(dataURL => {
        clearTimeout(drawTimeout);
        clearTimeout(giveUp);

        const index = dataURL.indexOf(',');
        const base64 = dataURL.substring(index + 1);
        const arrayBuffer = base64ToArrayBuffer(base64);
        const type = 'image/png';
        resolve({
            type,
            data: arrayBuffer
        });
    });
    if (now) vm.renderer.draw();
});

/**
 * 本家は vm.saveProjectSb3DontZip()。このサイトのSB3保存には、Scratch用の変換や3Dモデルが入るので、
 * ファイルに保存する時とまったく同じ中身を取り出して使う (BoostFrog)
 * @returns {Promise<Record<string, Uint8Array>>} ファイル名 → 中身
 */
const getProjectFiles = vm => Promise.resolve(vm.saveProjectSb3('arraybuffer')).then(unzip);

/* 素材は、名前が同じなら中身も同じとみなして1回だけ保存する(名前が md5 なので)。
   このサイトの保存には、名前がいつも同じで中身が変わるファイル(元のブロックの控えなど)も入るので、名前の前に中身の印を付けて見分ける */
const assetKey = async (name, read) => {
    if (name === 'project.json' || /^[0-9a-f]{32}\.\w+$/.test(name)) return name;
    let mark;
    try {
        mark = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await read()))].map(i => i.toString(16).padStart(2, '0')).join('');
    } catch (e) {
        mark = `${Date.now()}-${Math.random()}`;
    }
    return `${mark}!${name}`;
};
const assetName = key => key.replace(/^[^!]*!/, '');
const unzip = async data => {
    const zip = await vmNow().exports.JSZip.loadAsync(data);
    const files = {};
    for (const file of Object.values(zip.files)) {
        if (!file.dir) files[await assetKey(file.name, () => file.async('uint8array'))] = await file.async('uint8array');
    }
    if (!files['project.json']) throw new Error('project.json is missing');
    return files;
};

/**
 * @param {VirtualMachine} vm scratch-vm instance
 * @param {string} title project title
 * @param {MetadataType} type restore point type
 * @returns {Promise<void>} resolves when the restore point is created
 */
const createRestorePoint = (
    vm,
    title,
    type,
    now
) => Promise.all([openDB(), getProjectFiles(vm), generateThumbnail(vm, now)]).then(([db, projectFiles, thumbnailData]) =>
    writeRestorePoint(db, projectFiles, thumbnailData, title, type, Math.round(Date.now() / 1000), vm.runtime.stageWidth, vm.runtime.stageHeight));

/**
 * 1つの復元ポイントを書き込む。前の「自動保存」から引っ越す時にも使う (BoostFrog)
 * @returns {Promise<number>} できた復元ポイントの番号
 */
const writeRestorePoint = (db, projectFiles, thumbnailData, title, type, created, thumbnailWidth, thumbnailHeight) => new Promise((resolveTransaction, rejectTransaction) => {
    const jsonData = projectFiles['project.json'];
    const projectAssetIDs = Object.keys(projectFiles).filter(i => i !== 'project.json');
    if (projectAssetIDs.length === 0) {
        throw new Error('There are no assets in this project');
    }

    {
        const transaction = db.transaction(ALL_STORES, 'readwrite');
        transaction.oncomplete = () => {
            resolveTransaction(generatedId);
        };
        transaction.onabort = () => {
            rejectTransaction(new Error(`Creating restore point: ${transaction.error}`));
        };

        // Will be generated by database
        /** @type {IDBValidKey} */
        let generatedId = null;

        const writeThumbnail = () => {
            const thumbnailStore = transaction.objectStore(THUMBNAIL_STORE);
            if (thumbnailData.data.byteLength) thumbnailStore.add(thumbnailData, generatedId);
        };

        const writeMissingAssets = async missingAssets => {
            const assetStore = transaction.objectStore(ASSET_STORE);
            for (const assetId of missingAssets) {
                await new Promise(resolveAsset => {
                    // TODO: should we insert arraybuffer or uint8array?
                    const assetData = projectFiles[assetId];
                    const request = assetStore.add(assetData, assetId);
                    request.onsuccess = () => {
                        resolveAsset();
                    };
                });
            }

            writeThumbnail();
        };

        const checkMissingAssets = () => {
            const assetStore = transaction.objectStore(ASSET_STORE);
            const keyRequest = assetStore.getAllKeys();
            keyRequest.onsuccess = () => {
                const savedAssets = new Set(keyRequest.result);
                const missingAssets = projectAssetIDs.filter(assetId => !savedAssets.has(assetId));
                writeMissingAssets(missingAssets).catch(error => {
                    rejectTransaction(error);
                    transaction.abort();
                });
            };
        };

        const writeProjectJSON = () => {
            const projectStore = transaction.objectStore(PROJECT_STORE);
            const request = projectStore.add(jsonData, generatedId);
            request.onsuccess = () => {
                checkMissingAssets();
            };
        };

        const writeMetadata = () => {
            const assetSizeData = {};
            for (const assetId of projectAssetIDs) {
                const assetData = projectFiles[assetId];
                assetSizeData[assetId] = assetData.byteLength;
            }

            /** @type {Metadata} */
            const metadata = {
                title,
                created,
                type,
                projectSize: jsonData.byteLength,
                thumbnailSize: thumbnailData.data.byteLength,
                thumbnailWidth,
                thumbnailHeight,
                assets: assetSizeData
            };

            const metadataStore = transaction.objectStore(METADATA_STORE);
            const request = metadataStore.add(metadata);
            request.onsuccess = () => {
                generatedId = request.result;
                writeProjectJSON();
            };
        };

        writeMetadata();
    }
});

/**
 * @param {number} id the restore point's ID
 * @returns {Promise<void>} Resovles when the restore point has been deleted.
 */
const deleteRestorePoint = id => openDB().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(ALL_STORES, 'readwrite');
    transaction.oncomplete = () => {
        resolve();
    };
    transaction.onabort = () => {
        reject(new Error(`Deleting restore point: ${transaction.error}`));
    };

    const metadataStore = transaction.objectStore(METADATA_STORE);
    const request = metadataStore.delete(id);
    request.onsuccess = () => {
        removeExtraneousData(transaction);
    };
}));

/**
 * @returns {Promise<void>} Resolves when all data in the database has been deleted.
 */
const deleteAllRestorePoints = () => openDB().then(db => new Promise((resolveTransaction, rejectTransaction) => {
    const transaction = db.transaction(ALL_STORES, 'readwrite');
    transaction.oncomplete = () => {
        resolveTransaction();
    };
    transaction.onabort = () => {
        rejectTransaction(new Error(`Deleting all restore points: ${transaction.error}`));
    };

    const deleteEverything = async () => {
        for (const storeName of ALL_STORES) {
            await new Promise(resolve => {
                const store = transaction.objectStore(storeName);
                const request = store.clear();
                request.onsuccess = () => {
                    resolve();
                };
            });
        }
    };

    deleteEverything();
}));

/**
 * @param {number} id the restore point's ID
 * @returns {Promise<{title: string, blob: Blob}>} Resolves with compressed project data and title.
 */
const exportRestorePoint = async (id, compression = 'DEFLATE') => {
    const db = await openDB();

    /**
     * @returns {Promise<Metadata>} Resolves with internal metadata.
     */
    const getMetadata = () => new Promise((resolve, reject) => {
        const transaction = db.transaction([METADATA_STORE], 'readonly');
        transaction.onerror = event => {
            reject(new Error(`Getting restore point metadata: ${event.target.error}`));
        };

        const metadataStore = transaction.objectStore(METADATA_STORE);
        const request = metadataStore.get(id);
        request.onsuccess = () => {
            if (request.result) {
                resolve(request.result);
            } else {
                reject(new Error(`Restore point metadata ${id} does not exist`));
            }
        };
    });

    /**
     * @returns {Promise<Uint8Array>} Resolves with binary data for project.json.
     */
    const getProjectJSON = () => new Promise((resolve, reject) => {
        const transaction = db.transaction([PROJECT_STORE], 'readonly');
        transaction.onerror = event => {
            reject(new Error(`Getting restore point project: ${event.target.error}`));
        };

        const projectStore = transaction.objectStore(PROJECT_STORE);
        const request = projectStore.get(id);
        request.onsuccess = () => {
            if (request.result) {
                resolve(request.result);
            } else {
                reject(new Error(`Restore point project ${id} does not exist`));
            }
        };
    });

    /**
     * @param {string[]} md5exts Assets to fetch
     * @returns {Promise<Array<{md5ext: string, data: Uint8Array}>>} Resolves with asset IDs and binary data
     */
    const getAssets = md5exts => new Promise((resolveAssets, rejectAssets) => {
        const transaction = db.transaction([ASSET_STORE], 'readonly');
        transaction.onerror = event => {
            rejectAssets(new Error(`Getting asset: ${event.target.error}`));
        };

        const projectStore = transaction.objectStore(ASSET_STORE);
        const promises = [];
        for (const md5ext of md5exts) {
            promises.push(new Promise(resolveRequest => {
                const request = projectStore.get(md5ext);
                request.onsuccess = () => {
                    if (request.result) {
                        resolveRequest({
                            md5ext,
                            data: request.result
                        });
                    } else {
                        // We'll ignore this, so that a single asset missing somehow does not
                        // completely break exporting the restore point.
                        resolveRequest(null);
                    }
                };
            }));
        }

        // Don't resolve/reject the getAssets() promise until we're done so the transaction error handler still works.
        Promise.all(promises)
            .then(assets => {
                resolveAssets(assets.filter(i => i !== null));
            })
            .catch(err => {
                rejectAssets(err);
            });
    });

    const metadata = await getMetadata();
    const projectJSON = await getProjectJSON();
    const assets = await getAssets(Object.keys(metadata.assets));

    const zip = new (vmNow().exports.JSZip)();
    zip.file('project.json', projectJSON);
    for (const asset of assets) {
        zip.file(assetName(asset.md5ext), asset.data);
    }

    const blob = await zip.generateAsync({
        type: 'blob',
        compression
    });

    return {
        title: metadata.title,
        blob
    };
};

/**
 * @returns {Promise<{totalSize: number; restorePoints: Array<Manifest & {id: number}>}>} Restore point information.
 */
const getAllRestorePoints = () => openDB().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction([METADATA_STORE], 'readonly');
    transaction.onerror = event => {
        reject(new Error(`Getting all restore points: ${event.target.error}`));
    };

    /** @type {Metadata[]} */
    const restorePoints = [];
    /** @type {Set<string>} */
    const countedAssets = new Set();
    let totalSize = 0;

    const metadataStore = transaction.objectStore(METADATA_STORE);
    const request = metadataStore.openCursor(null, 'prev');
    request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) {
            const parsed = parseMetadata(cursor.value);
            parsed.id = cursor.key;
            restorePoints.push(parsed);

            totalSize += parsed.projectSize;
            totalSize += parsed.thumbnailSize;
            for (const [assetId, assetSize] of Object.entries(parsed.assets)) {
                if (!countedAssets.has(assetId)) {
                    countedAssets.add(assetId);
                    totalSize += assetSize;
                }
            }

            cursor.continue();
        } else {
            resolve({
                totalSize,
                restorePoints
            });
        }
    };
}));

/**
 * @param {number} id restore point's ID
 * @returns {Promise<string>} The URL to load
 */
const getThumbnail = id => openDB().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction([THUMBNAIL_STORE], 'readonly');
    transaction.onerror = event => {
        reject(new Error(`Getting thumbnail: ${event.target.error}`));
    };

    const thumbnailStore = transaction.objectStore(THUMBNAIL_STORE);
    const request = thumbnailStore.get(id);
    request.onsuccess = () => {
        const thumbnail = request.result;
        if (!thumbnail) {
            reject(new Error('No thumbnail found'));
            return;
        }

        const blob = new Blob([thumbnail.data], {
            type: thumbnail.type
        });
        const url = URL.createObjectURL(blob);
        resolve(url);
    };
}));

const DEFAULT_INTERVAL = 1000 * 60 * 5;
const INTERVAL_STORAGE_KEY = 'tw:restore-point-interval';

const readInterval = () => {
    try {
        const stored = localStorage.getItem(INTERVAL_STORAGE_KEY);
        if (stored) {
            const number = +stored;
            if (Number.isFinite(number)) {
                return number;
            }
        }
    } catch (e) {
        // ignore
    }
    return DEFAULT_INTERVAL;
};

const saveInterval = interval => {
    try {
        localStorage.setItem(INTERVAL_STORAGE_KEY, interval);
    } catch (err) {
        // ignore
    }
};

const RestorePointAPI = {
    TYPE_AUTOMATIC,
    TYPE_MANUAL,
    getAllRestorePoints,
    createRestorePoint,
    removeExtraneousRestorePoints,
    deleteRestorePoint,
    deleteAllRestorePoints,
    getThumbnail,
    exportRestorePoint,
    readInterval,
    saveInterval
};
/* ========== src/containers/tw-restore-point-manager.jsx ========== */
const P = new URLSearchParams(location.search);
const JA = !/^en/i.test(P.get('lang') || document.documentElement.lang || 'ja');
const MSG = JA ? {
    title: '復元ポイント', create: '今すぐ作る', creating: '復元ポイントを作成しています…', success: '復元ポイントを作りました', failed: '復元ポイントを作成できませんでした',
    confirmLoad: '保存していない変更があります。既存のプロジェクトを置き換えますか?', confirmDelete: '"{projectTitle}"を本当に削除しますか? 元に戻すことはできません。',
    confirmDeleteAll: '本当に全ての復元ポイントを削除しますか? 元に戻すことはできません。', loadError: '復元ポイントを読み込み中のエラー:{error}', exportError: '復元ポイントのエクスポート中にエラーが発生しました:{error}',
    description: 'この端末の中だけの控えです。消えることもあるので、大事な作品はファイルにも保存してください。', interval: '{time}に復元ポイントを作る', never: 'なし', minute: '1分ごと', minutes: '{n}分ごと',
    off: '復元ポイントを無効にするのは危険です。', loading: '読み込み中…', empty: '復元ポイントはありません。', assets: '{n}個のアセット', size: '推定ストレージ使用量: {size}', deleteAll: '全て消去する', del: '削除', exp: 'ファイルにする',
    left: '前回の「{name}」({when})が残っています', open: '続きを開く', dismiss: '閉じる', untitled: '名前なし'
} : {
    title: 'Restore Points', create: 'Create now', creating: 'Creating restore point…', success: 'Restore point created', failed: 'Could not create restore point',
    confirmLoad: 'You have unsaved changes. Replace existing project?', confirmDelete: 'Are you sure you want to delete "{projectTitle}"? This cannot be undone.',
    confirmDeleteAll: 'Are you sure you want to delete ALL restore points? This cannot be undone.', loadError: 'Error loading restore point: {error}', exportError: 'Error exporting restore point: {error}',
    description: 'Kept only on this device and may disappear at any time. Save important projects to a file too.', interval: 'Restore points are created {time}.', never: 'never', minute: 'every minute', minutes: 'every {n} minutes',
    off: 'Disabling restore points is dangerous.', loading: 'Loading...', empty: 'No restore points found.', assets: '{n} assets', size: 'Estimated storage used: {size}', deleteAll: 'Delete All', del: 'Delete', exp: 'Export',
    left: 'Unsaved work: {name} ({when})', open: 'Open', dismiss: 'Dismiss', untitled: 'Untitled'
};
const fmt = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (tag === 'button') e.type = 'button'; if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const parts = () => window.__bfParts;
const toast = (...a) => parts() && parts().toast(...a);

const SAVE_DELAY = 250;
const MINIMUM_SAVE_TIME = 1000;
const MAX_RUNNING_DELAY = 1000 * 60 * 10;
const SAVED_KEY = 'tw:restore-point-saved';   // ファイルに保存した時の、いちばん新しい復元ポイントの番号
const SEEN_KEY = 'tw:restore-point-seen';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const getItem = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const setItem = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };

const state = {loading: true, totalSize: 0, restorePoints: [], error: null, interval: RestorePointAPI.readInterval(), exporting: new Set()};
let timeout = null, restorePointDue = false, runningDelayExpired = false;
let changed = false, touched = false, quiet = 0, hooked = null, creating = null, loadingProject = false;

const projectTitle = () => String((window.__bfName && window.__bfName()) || MSG.untitled).trim() || MSG.untitled;
const isRunning = () => vmNow().runtime.threads.some(t => !t.updateMonitor);
const isDragging = () => { const w = window.__inspWS; return !!(w && w.isDragging && w.isDragging()); };

const queueRestorePoint = () => {
    if (timeout || state.interval < 0) {
        return;
    }
    timeout = setTimeout(() => {
        restorePointDue = true;
        timeout = setTimeout(() => {
            runningDelayExpired = true;
            createRestorePointIfDue();
        }, MAX_RUNNING_DELAY);
        createRestorePointIfDue();
    }, window.__twIsBig && window.__twIsBig() ? Math.max(state.interval, 1000 * 60 * 15) : state.interval);   // 巨大なリストのある作品は、保存が重いので15分以上あける
};

const createRestorePointIfDue = () => {
    if (window.__twIsHuge && window.__twIsHuge()) return;   // 大きすぎて、作ろうとするとタブが落ちる
    if (!restorePointDue || loadingProject || creating || (isRunning() && !runningDelayExpired)) {
        return;
    }
    // ブロックをつかんでいる間は、引っかからないように待つ
    if (isDragging()) {
        setTimeout(createRestorePointIfDue, 1000);
        return;
    }
    // cancel any secondary timeout that may be running
    // but leave timeout set so we don't queue up another one yet
    clearTimeout(timeout);
    restorePointDue = false;
    runningDelayExpired = false;
    const mine = timeout;
    makeRestorePoint(RestorePointAPI.TYPE_AUTOMATIC).then(() => {
        if (timeout === mine) timeout = null;
        if (changed && again) queueRestorePoint();
    });
};

const cancelQueuedRestorePoint = () => {
    if (timeout) {
        clearTimeout(timeout);
        timeout = null;
        restorePointDue = false;
        runningDelayExpired = false;
    }
};

let again = false;   // 作っている間にも変更があったか
const makeRestorePoint = (type, now) => {
    if (creating) return creating;
    again = false;
    if (view) { state.loading = true; render(); }
    if (!now) status(MSG.creating);
    return creating = Promise.all([
        // Wait a little bit before saving so UI can update before saving, which can cause stutter
        ready.then(() => (now ? null : sleep(SAVE_DELAY)))
            .then(() => RestorePointAPI.createRestorePoint(vmNow(), projectTitle(), type, now))
            .then(() => RestorePointAPI.removeExtraneousRestorePoints()),
        // Force saves to not be instant so people can see that we're making a restore point
        // It also makes refreshes less likely to cause accidental clicks in the modal
        now ? null : sleep(MINIMUM_SAVE_TIME)
    ]).then(() => {
        status('');
        return true;
    }).catch(error => {
        console.error('[restore point]', error);
        status('');
        toast(MSG.failed);
        return false;
    }).then(ok => {
        creating = null;
        if (view) refreshState();
        setTimeout(createRestorePointIfDue, 0);
        return ok;
    });
};

const refreshState = () => {
    Object.assign(state, {loading: true, error: null, restorePoints: []});
    render();
    return ready.then(() => RestorePointAPI.getAllRestorePoints()).then(data => {
        Object.assign(state, {loading: false, totalSize: data.totalSize, restorePoints: data.restorePoints});
        render();
    }).catch(handleModalError);
};

const handleModalError = error => {
    console.error('Restore point error', error);
    Object.assign(state, {error: `${error}`, loading: false});
    render();
};

const handleClickDelete = id => {
    const title = state.restorePoints.find(i => i.id === id).title;
    if (!confirm(fmt(MSG.confirmDelete, {projectTitle: title}))) {
        return;
    }
    state.loading = true;
    render();
    RestorePointAPI.deleteRestorePoint(id).then(refreshState).catch(handleModalError);
};

const handleClickDeleteAll = () => {
    if (!confirm(MSG.confirmDeleteAll)) {
        return;
    }
    state.loading = true;
    render();
    RestorePointAPI.deleteAllRestorePoints().then(refreshState).catch(handleModalError);
};

const handleClickExport = id => {
    if (state.exporting.has(id)) {
        return;
    }
    state.exporting.add(id);
    render();
    RestorePointAPI.exportRestorePoint(id).then(result => {
        const a = el('a');
        a.href = URL.createObjectURL(result.blob);
        a.download = `${result.title.replace(/[\\/:*?"<>|]/g, '_')}.sb3`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }).catch(error => {
        console.error(error);
        alert(fmt(MSG.exportError, {error}));
    }).then(() => {
        state.exporting.delete(id);
        render();
    });
};

const canLoadProject = () => !P.has('collab') && !loadingProject && !creating && (!changed || confirm(MSG.confirmLoad));

const loadRestorePoint = async id => {
    loadingProject = true;
    try {
        const result = await RestorePointAPI.exportRestorePoint(id, 'STORE');
        // 今の変更も、復元ポイントに残してから置きかえる(古い物が片付けられることがあるので、先に中身を取り出しておく)
        if (changed) await makeRestorePoint(RestorePointAPI.TYPE_AUTOMATIC, true);
        const data = await result.blob.arrayBuffer();
        if (parts()) parts().closePanel();
        if (await window.__twLoadProject(data, result.title) === false) throw new Error(window.__twLastLoadError || '?');
        window.__twSaveHandle = null;   // 上書き保存で、前に開いていたファイルを消してしまわないように
    } catch (error) {
        console.error(error);
        alert(fmt(MSG.loadError, {error}));
    } finally {
        loadingProject = false;
        createRestorePointIfDue();
    }
};

const handleClickLoad = id => {
    if (canLoadProject()) loadRestorePoint(id);
};

const handleChangeInterval = e => {
    const interval = +e.target.value;
    RestorePointAPI.saveInterval(interval);
    state.interval = interval;
    if (timeout && !creating) cancelQueuedRestorePoint();
    if (changed) queueRestorePoint();
    render();
};

/* ---------- エディタとつなぐ ---------- */
const hook = () => {
    const vm = vmNow();
    if (!vm || hooked === vm) return;
    hooked = vm;
    vm.runtime.on('PROJECT_LOADED', () => {
        changed = touched = false;
        quiet = Date.now() + 2500;
        if (!creating) cancelQueuedRestorePoint();
    });
    vm.runtime.on('PROJECT_CHANGED', () => {
        if (Date.now() < quiet || !touched) return;
        changed = true;
        if (creating) again = true;
        else if (!timeout) queueRestorePoint();
    });
    vm.runtime.on('PROJECT_RUN_STOP', () => setTimeout(createRestorePointIfDue, 0));
};
['pointerdown', 'keydown'].forEach(n => document.addEventListener(n, e => {
    const b = document.getElementById('inspectorBackdrop');
    if (b && !b.classList.contains('hidden') && b.contains(e.target)) touched = true;
}, true));
setInterval(hook, 1500);
hook();
// 閉じる・ほかのアプリに切りかえる時は、待たずに作る(スマホでは、そのまま消されることがあるため)
document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !timeout || !changed || creating || loadingProject) return;
    cancelQueuedRestorePoint();
    makeRestorePoint(RestorePointAPI.TYPE_AUTOMATIC, true).then(() => { if (again) queueRestorePoint(); });
});
window.__bfDirty = () => changed;   // ファイルに保存していない変更があるか
window.__bfSaved = () => {
    changed = false;
    if (!creating) cancelQueuedRestorePoint();
    (creating || ready).then(() => RestorePointAPI.getAllRestorePoints()).then(d => { if (d.restorePoints[0]) setItem(SAVED_KEY, d.restorePoints[0].id); }).catch(() => {});
};

/* 前の「自動保存」(boostfrog-autosave)の中身を、復元ポイントに移す。移せた物だけ、前の所から消す。前の版を開いたままのタブが、あとから保存することもあるので、開くたびに見る */
const migrate = async () => {
    const NAME = 'boostfrog-autosave';
    if (typeof indexedDB === 'undefined') return;
    const old = await new Promise((resolve, reject) => {
        const q = indexedDB.open(NAME, 1);
        let fresh = false;
        q.onupgradeneeded = () => { fresh = true; q.transaction.abort(); };
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => (fresh ? resolve(null) : reject(q.error));
    });
    if (!old) return;
    const get = (store, f) => new Promise((resolve, reject) => { const q = f(old.transaction([store], 'readonly').objectStore(store)); q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error); });
    try {
        const metas = (await get('meta', s => s.getAll())).sort((a, b) => a.id - b.id), db = await openDB();
        for (const m of metas) {
            const blob = await get('data', s => s.get(m.id));
            if (!blob) continue;
            let files;
            try { files = await unzip(blob); } catch (e) { console.warn('[restore point]', m.name, e); continue; }
            // 引っ越した物は、自動では消さない
            const id = await writeRestorePoint(db, files, {type: 'image/png', data: new ArrayBuffer(0)}, m.name, TYPE_MANUAL, Math.round(m.id / 1000), 480, 360);
            if (m.saved) setItem(SAVED_KEY, id);
            await new Promise((resolve, reject) => { const t = old.transaction(['meta', 'data'], 'readwrite'); t.objectStore('meta').delete(m.id); t.objectStore('data').delete(m.id); t.oncomplete = resolve; t.onabort = () => reject(t.error); });
        }
    } finally {
        old.close();
    }
};
const whenVM = () => new Promise(resolve => { const f = () => { const v = vmNow(); if (v && v.exports && v.exports.JSZip) resolve(); else setTimeout(f, 300); }; f(); });
const ready = whenVM().then(() => (navigator.locks ? navigator.locks.request('bf-restore-move', migrate) : migrate())).catch(e => console.warn('[restore point] move', e));

/* 保存しないまま閉じたときは、次に開いたときに続きを出す */
const relative = date => {
    const s = (date - Date.now()) / 1000, a = Math.abs(s);
    if (typeof Intl === 'undefined' || typeof Intl.RelativeTimeFormat === 'undefined') return '';
    const f = new Intl.RelativeTimeFormat(JA ? 'ja' : 'en', {numeric: 'auto'});
    return a < 45 ? f.format(Math.round(s), 'second') : a < 2700 ? f.format(Math.round(s / 60), 'minute') : a < 79200 ? f.format(Math.round(s / 3600), 'hour') : f.format(Math.round(s / 86400), 'day');
};
const absolute = date => `${date.toLocaleDateString(JA ? 'ja' : 'en')}, ${date.toLocaleTimeString(JA ? 'ja' : 'en', {hour: 'numeric', minute: '2-digit'})}`;
const linked = P.get('project') || P.get('id') || P.get('p') || P.get('projectId') || P.get('project_id') || P.get('project_url') || P.has('collab') || /^#\/?(\d+|https?:)/i.test(location.hash || '');
if (!linked && P.get('new') !== 'none' && !P.has('win')) setTimeout(() => {
    ready.then(() => RestorePointAPI.getAllRestorePoints()).then(({restorePoints: [b]}) => {
        if (!b || touched || String(b.id) === getItem(SAVED_KEY) || String(b.id) === getItem(SEEN_KEY)) return;
        const done = () => setItem(SEEN_KEY, b.id), date = new Date(b.created * 1000);
        toast(fmt(MSG.left, {name: b.title, when: relative(date) || absolute(date)}), [[MSG.open, () => { done(); handleClickLoad(b.id); }, 'bfgo'], [MSG.dismiss, done]], 0);
    }).catch(() => {});
}, 2600);

/* ========== src/components/tw-restore-point-modal ========== */
const EXPORT_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 -960 960 960" aria-hidden="true"><path fill="currentColor" d="M480-294.212 265.287-508.925l47.838-47.837 133.5 133.5V-836h66.75v412.738l133.5-133.5 47.837 47.837zM190.75-124c-17.8 0-33.375-6.675-46.725-20.025C130.675-157.375 124-172.95 124-190.75v-159.088h66.75v159.088h578.5v-159.087H836v159.087c0 17.8-6.675 33.375-20.025 46.725C802.625-130.675 787.05-124 769.25-124z"/></svg>';
const DELETE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 4.233 4.233" aria-hidden="true"><rect width=".57" height="3.7" x="-3.278" y="-1.85" ry=".285" fill="currentColor" transform="rotate(-135)"/><rect width=".57" height="3.7" x="-.285" y="-4.843" ry=".285" fill="currentColor" transform="rotate(135)"/></svg>';
const css = el('style');
css.textContent = `
.bf-panel.twrp{width:min(600px,100%)}
.twrp .bf-body{display:flex;flex-direction:column;gap:14px;padding:2px 18px 18px}.twrp p{margin:0}.twrp .twrp-note{color:var(--mute);font-size:13px}
.twrp select{font:600 14px system-ui,sans-serif;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:8px;min-height:34px;padding:0 6px;margin-right:4px}
.twrp-top{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.twrp-off{padding:.5rem;border-radius:.5rem;background-color:rgba(255,0,0,.18);border:2px solid rgba(255,0,0,.568);font-weight:bold}
.twrp-error{font-family:monospace;user-select:text;-webkit-user-select:text}
.twrp-list{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem}
.twrp-point{box-sizing:border-box;width:100%;display:flex;align-items:center;border:2px solid var(--line);padding:.5rem;border-radius:.5rem;gap:.6rem}
.twrp-point.go{cursor:pointer}.twrp-point.go:hover,.twrp-point.go:focus-visible{border-color:var(--brand);outline:0}
.twrp-text{min-width:0;font-size:13px;color:var(--ink2)}.twrp-text b{display:block;font-size:14px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.twrp-thumb{flex-shrink:0;width:100px;height:75px;display:flex;align-items:center;justify-content:center;font-size:2em;color:var(--mute)}.twrp-thumb img{display:block;border-radius:.25rem;width:100%;height:100%;object-fit:contain}
.twrp-buttons{margin-left:auto;display:flex;flex-direction:row;gap:.25rem}
.bf-panel .twrp-buttons button{border:0;background:none;border-radius:100%;width:40px;height:40px;min-height:0;padding:0;display:flex;align-items:center;justify-content:center}.bf-panel .twrp-buttons button:hover{background:var(--tint)}.twrp button[disabled]{opacity:.5}
.twrp-extra{display:flex;justify-content:space-between;align-items:center;gap:1rem;font-size:13px}.bf-panel .twrp-extra button{background:#e5484d;border-color:#e5484d;color:#fff}
#twrpStatus{position:fixed;right:14px;bottom:14px;z-index:2147482000;pointer-events:none;padding:6px 12px;border-radius:9px;background:var(--surface);color:var(--ink2);border:1px solid var(--line);font:600 12px system-ui,sans-serif}
@media (max-width:700px){.bf-panel.twrp{width:100%}.twrp-thumb{width:72px;height:54px}}`;
document.head.appendChild(css);

const status = text => {
    let e = document.getElementById('twrpStatus');
    if (!text) { if (e) e.remove(); return; }
    const b = document.getElementById('inspectorBackdrop');
    if (!b || b.classList.contains('hidden')) return;   // 遊んでいる時は出さない
    if (!e) { e = el('div'); e.id = 'twrpStatus'; e.setAttribute('role', 'status'); document.body.appendChild(e); }
    e.textContent = text;
};

const MINUTE = 1000 * 60;
const INTERVAL_OPTIONS = [MINUTE * 1, MINUTE * 5, MINUTE * 10, MINUTE * 15, MINUTE * 30, -1];
const intervalSelector = () => {
    const s = el('select');
    (INTERVAL_OPTIONS.includes(state.interval) ? INTERVAL_OPTIONS : [...INTERVAL_OPTIONS, state.interval]).forEach(interval => {
        const o = el('option', '', !INTERVAL_OPTIONS.includes(interval) ? `${interval}ms` : interval < 0 ? MSG.never : interval === MINUTE ? MSG.minute : fmt(MSG.minutes, {n: Math.round(interval / MINUTE)}));
        o.value = interval;
        s.appendChild(o);
    });
    s.value = state.interval;
    s.onchange = handleChangeInterval;
    return s;
};

let view = null, urls = new Map();   // urls: 番号 → 小さい絵の Promise
const freeThumbnails = () => { urls.forEach(p => p.then(u => u && URL.revokeObjectURL(u))); urls = new Map(); };
const restorePoint = p => {
    const r = el('div', 'twrp-point'), th = el('div', 'twrp-thumb'), t = el('div', 'twrp-text'), date = new Date(p.created * 1000), rel = relative(date);
    if (!urls.has(p.id)) urls.set(p.id, RestorePointAPI.getThumbnail(p.id).catch(() => null));
    urls.get(p.id).then(u => {
        if (!u) { th.textContent = '?'; return; }
        const i = el('img');
        i.src = u; i.draggable = false; i.alt = '';
        th.appendChild(i);
    });
    t.appendChild(el('b', '', p.title));
    t.appendChild(el('div', '', rel ? `${rel} (${absolute(date)})` : absolute(date)));
    t.appendChild(el('div', '', `${formatBytes(Object.values(p.assets).reduce((a, b) => a + b, p.projectSize + p.thumbnailSize))}, ${fmt(MSG.assets, {n: Object.keys(p.assets).filter(i => !i.includes('!')).length})}`));
    r.appendChild(th);
    r.appendChild(t);
    const bs = el('div', 'twrp-buttons');
    [[MSG.exp, EXPORT_ICON, handleClickExport], [MSG.del, DELETE_ICON, handleClickDelete]].forEach(([label, icon, fn]) => {
        const b = el('button');
        b.innerHTML = icon;
        b.title = label;
        b.setAttribute('aria-label', label);
        b.disabled = state.exporting.has(p.id);
        b.onclick = e => { e.stopPropagation(); fn(p.id); };
        bs.appendChild(b);
    });
    r.appendChild(bs);
    // 共同編集の部屋では、みんなの作品が置きかわってしまうので、戻すのはなし(ファイルにはできる)
    if (!P.has('collab')) {
        r.classList.add('go');
        r.tabIndex = 0;
        r.setAttribute('role', 'button');
        r.onclick = () => handleClickLoad(p.id);
        r.onkeydown = e => { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); r.onclick(); } };
    }
    return r;
};

const render = () => {
    if (!view) return;
    if (!view.isConnected) { view = null; freeThumbnails(); return; }
    const top = view.scrollTop;
    view.textContent = '';
    view.appendChild(el('p', 'twrp-note', MSG.description));
    const bar = el('div', 'twrp-top'), line = el('p'), [a, b] = MSG.interval.split('{time}'), mk = el('button', 'bfgo', MSG.create);
    line.append(a, intervalSelector(), b);
    mk.disabled = state.loading;
    mk.onclick = () => makeRestorePoint(RestorePointAPI.TYPE_MANUAL);
    bar.append(line, mk);
    view.appendChild(bar);
    if (state.interval < 0) view.appendChild(el('p', 'twrp-off', MSG.off));
    if (state.error) view.appendChild(el('p', 'twrp-error', state.error));
    else if (state.loading) view.appendChild(el('div', '', creating ? MSG.creating : MSG.loading));
    else if (!state.restorePoints.length) view.appendChild(el('div', '', MSG.empty));
    else {
        const list = el('div', 'twrp-list'), ex = el('div', 'twrp-extra'), all = el('button', '', MSG.deleteAll);
        state.restorePoints.forEach(p => list.appendChild(restorePoint(p)));
        all.onclick = handleClickDeleteAll;
        ex.append(el('div', '', fmt(MSG.size, {size: formatBytes(state.totalSize)})), all);
        view.append(list, ex);
    }
    view.scrollTop = top;
};
const open = () => {
    freeThumbnails();
    view = parts().openPanel(MSG.title);
    view.panel.classList.add('twrp');
    refreshState();
};
window.__twRestorePoints = {open, title: MSG.title, api: RestorePointAPI, create: makeRestorePoint, ready};
})();
