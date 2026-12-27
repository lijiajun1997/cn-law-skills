/**
 * 律师工作台的持久化层：存储域声明 + 串行写入 + 变更订阅。
 *
 * 数据落在 DSH 的 JSON 存储后端（`$DSH_HOME/storages/lawyer_workbench/`），
 * 与会话无关，因此跨对话、跨重启可见。记录按「每条一个文件」存放：
 * 单条记录损坏时由存储域备份并跳过，不会拖垮整个工作台。
 */
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain';
import { DEFAULT_SETTINGS, RECORDS, recordSchema, settingsSchema } from './model.js';

/** 存储域名（同时是后端单元名）。 */
export const DOMAIN_NAME = 'lawyer_workbench';

/** 存储域格式版本。字段只增不减时保持不变；破坏性变更才递增。 */
export const DOMAIN_VERSION = 1;

const tables = {};
for (const [kind, definition] of Object.entries(RECORDS)) {
	tables[definition.table] = domainTable(recordSchema(kind));
}

/** 工作台存储域声明。 */
export const workbenchDomain = defineDomain({
	name: DOMAIN_NAME,
	version: DOMAIN_VERSION,
	layout: 'per-record',
	invalidRecords: 'backup-and-skip',
	tables,
	global: { schema: settingsSchema, initial: DEFAULT_SETTINGS },
});

/**
 * 已打开的存储域：同步读、串行写、每次写入后递增修订号并通知订阅者。
 */
export class WorkbenchStore {
	/**
	 * @param {object} domain - `ctx.storageDomain.open()` 返回的域句柄。
	 */
	constructor(domain) {
		this.domain = domain;
		this.revision = 1;
		this.listeners = new Set();
		this.chain = Promise.resolve();
	}

	/**
	 * 某张表（按实体种类）。
	 * @param {string} kind - 实体种类。
	 * @returns {object} 存储域表。
	 */
	table(kind) {
		const definition = RECORDS[kind];
		if (definition === undefined) throw new Error(`未知实体种类：${kind}`);
		return this.domain.table(definition.table);
	}

	/**
	 * 读取一条记录。
	 * @param {string} kind - 实体种类。
	 * @param {string} id - 记录 id。
	 * @returns {object | undefined} 记录。
	 */
	get(kind, id) {
		return this.table(kind).get(id);
	}

	/**
	 * 读取某张表的全部记录。
	 * @param {string} kind - 实体种类。
	 * @returns {object[]} 记录数组（存储顺序）。
	 */
	all(kind) {
		return [...this.table(kind).entries()].map(([, value]) => value);
	}

	/**
	 * 读取某个项目的关联记录。
	 * @param {string} kind - 实体种类。
	 * @param {string} matterId - 项目 id。
	 * @returns {object[]} 关联记录。
	 */
	byMatter(kind, matterId) {
		return this.all(kind).filter((record) => record.matterId === matterId);
	}

	/** @returns {object} 当前设置。 */
	settings() {
		// 存储域的全局槽是属性句柄（`get()` / `set(value)`），不是方法。
		return this.domain.global.get();
	}

	/**
	 * 串行执行一次写操作；成功后递增修订号并通知订阅者。
	 * @template T
	 * @param {() => Promise<T> | T} work - 写操作。
	 * @returns {Promise<T>} 操作结果。
	 */
	serialize(work) {
		const run = this.chain.then(work);
		this.chain = run.then(() => undefined, () => undefined);
		return run.then((value) => {
			this.revision += 1;
			for (const listener of [...this.listeners]) {
				try {
					listener(this.revision);
				} catch {
					// 订阅者失败不影响已提交的写入。
				}
			}
			return value;
		});
	}

	/**
	 * 写入一条记录。
	 * @param {string} kind - 实体种类。
	 * @param {object} record - 已通过模型校验的记录。
	 * @returns {Promise<void>} 落盘完成。
	 */
	put(kind, record) {
		return this.serialize(() => this.table(kind).put(record.id, record));
	}

	/**
	 * 删除一条记录。
	 * @param {string} kind - 实体种类。
	 * @param {string} id - 记录 id。
	 * @returns {Promise<boolean>} 是否删除了记录。
	 */
	remove(kind, id) {
		return this.serialize(() => this.table(kind).delete(id));
	}

	/**
	 * 保存设置（整体替换）。
	 * @param {object} settings - 已通过校验的完整设置。
	 * @returns {Promise<void>} 落盘完成。
	 */
	setSettings(settings) {
		return this.serialize(() => this.domain.global.set(settings));
	}

	/**
	 * 订阅变更。
	 * @param {(revision: number) => void} listener - 监听器。
	 * @returns {() => void} 取消订阅。
	 */
	subscribe(listener) {
		this.listeners.add(listener);
		return () => { this.listeners.delete(listener) };
	}
}
