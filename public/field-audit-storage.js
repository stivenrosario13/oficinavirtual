(() => {
  const dbName = 'oficina-field-audit';
  let connection;

  function open() {
    connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('local');
        const jobs = request.result.createObjectStore('jobs', { keyPath: 'id' });
        jobs.createIndex('owner', 'owner');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => { connection = undefined; throw error; });
    return connection;
  }

  async function transaction(names, mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode);
      const request = operation(tx);
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = tx.onerror = () => reject(tx.error || new Error('No se pudo guardar en este dispositivo.'));
    });
  }

  globalThis.fieldAuditStorage = {
    get: key => transaction('local', 'readonly', tx => tx.objectStore('local').get(key)),
    put: (key, value) => transaction('local', 'readwrite', tx => tx.objectStore('local').put(value, key)),
    addLocal: (key, value) => transaction('local', 'readwrite', tx => tx.objectStore('local').add(value, key)),
    listLocal: prefix => transaction('local', 'readonly', tx =>
      tx.objectStore('local').getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'))),
    remove: key => transaction('local', 'readwrite', tx => tx.objectStore('local').delete(key)),
    list: owner => transaction('jobs', 'readonly', tx => tx.objectStore('jobs').index('owner').getAll(owner)),
    update: job => transaction('jobs', 'readwrite', tx => tx.objectStore('jobs').put(job)),
    complete: job => transaction(['local', 'jobs'], 'readwrite', tx => {
      tx.objectStore('local').put({agency:job.agency, at:new Date().toISOString()}, `last-synced:${job.owner}`);
      return tx.objectStore('jobs').delete(job.id);
    }),
    retry: (id, owner) => transaction('jobs', 'readwrite', tx => {
      const store = tx.objectStore('jobs');
      const request = store.get(id);
      request.onsuccess = () => {
        const job = request.result;
        if (job?.owner === owner && job.error) { delete job.error; store.put(job); }
      };
    }),
    enqueue: (job, draftKey) => transaction(['jobs', 'local'], 'readwrite', tx => {
      tx.objectStore('local').delete(draftKey);
      return tx.objectStore('jobs').add(job);
    }),
  };
})();
