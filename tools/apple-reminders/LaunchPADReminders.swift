import EventKit
import Foundation
import Security
import ServiceManagement
import SwiftUI

struct ReminderList: Identifiable {
    let id: String
    let title: String
    let account: String
}

struct SyncedReminder: Encodable {
    let id: String
    let title: String
    let dueAt: String?
    let allDay: Bool
    let completed: Bool

    init(_ reminder: EKReminder, timestamps: ISO8601DateFormatter) {
        let title = reminder.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        id = reminder.calendarItemIdentifier
        self.title = String(decoding: (title.isEmpty ? "Untitled reminder" : title).utf16.prefix(300), as: UTF16.self)
        completed = reminder.isCompleted
        guard let due = reminder.dueDateComponents, let year = due.year,
              let month = due.month, let day = due.day else {
            dueAt = nil
            allDay = false
            return
        }
        allDay = due.hour == nil
        var calendar = Calendar(identifier: .gregorian)
        if let zone = due.timeZone { calendar.timeZone = zone }
        dueAt = allDay ? String(format: "%04d-%02d-%02d", year, month, day) : calendar.date(from: due).map { timestamps.string(from: $0) }
    }
}

struct SyncedList: Encodable {
    let id: String
    let name: String
    let items: [SyncedReminder]
}

struct Snapshot: Encodable {
    let snapshotAt: String
    let lists: [SyncedList]
}

enum BridgeError: LocalizedError {
    case permission, missingLists, unavailable, pairing, tooLarge, upload

    var errorDescription: String? {
        switch self {
        case .permission: "Allow LaunchPAD Reminders in System Settings → Privacy & Security → Reminders."
        case .missingLists: "A selected list is unavailable. Check iCloud Reminders or update your list selection."
        case .unavailable: "Reminders did not respond. The last successful sync is still in LaunchPAD."
        case .pairing: "The sync key was rejected. Create a new key in LaunchPAD settings."
        case .tooLarge: "The selected lists are too large to sync together. Choose fewer lists and try again."
        case .upload: "LaunchPAD could not receive this sync. Try again in a moment."
        }
    }
}

enum SyncKeychain {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.arandmedia.launchpad-reminders",
        kSecAttrAccount as String: "sync-key"
    ]

    static func load() -> String {
        var attributes = query
        attributes[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(attributes as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    static func save(_ token: String) -> Bool {
        let secret = [kSecValueData as String: Data(token.utf8)]
        let status = SecItemUpdate(query as CFDictionary, secret as CFDictionary)
        if status != errSecItemNotFound { return status == errSecSuccess }
        return SecItemAdd(query.merging(secret) { _, value in value } as CFDictionary, nil) == errSecSuccess
    }
}

@MainActor
final class RemindersBridge: ObservableObject {
    @Published private(set) var lists: [ReminderList] = []
    @Published var selection: Set<String> = []
    @Published var allICloudLists = false
    @Published var inputKey = ""
    @Published private(set) var ready = false
    @Published private(set) var busy = false
    @Published private(set) var status = ""
    @Published private(set) var failed = false
    @Published private(set) var loginItem = SMAppService.mainApp.status == .enabled
    private let defaults = UserDefaults.standard
    private let store = EKEventStore()
    private let timestamps = ISO8601DateFormatter()
    private var key = ""
    private var timer: Timer?
    var canSync: Bool { ready && (allICloudLists || !selection.isEmpty) && !busy }

    init() {
        timestamps.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        selection = Set(defaults.stringArray(forKey: "reminderLists") ?? [])
        allICloudLists = defaults.bool(forKey: "allICloudReminderLists")
        key = SyncKeychain.load()
        ready = !key.isEmpty
        reloadLists()
        timer = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { [weak self] _ in
            Task { @MainActor in
                await self?.sync()
            }
        }
        if canSync { Task { await sync() } }
    }

    private func reloadLists() {
        guard EKEventStore.authorizationStatus(for: .reminder) == .fullAccess else { return }
        lists = store.calendars(for: .reminder).map {
            ReminderList(id: $0.calendarIdentifier, title: $0.title, account: $0.source.title)
        }.sorted { $0.title.localizedStandardCompare($1.title) == .orderedAscending }
    }

    func allowAccess() async {
        do {
            guard try await store.requestFullAccessToReminders() else { throw BridgeError.permission }
            reloadLists()
            failed = false
            status = lists.isEmpty ? "No reminder lists found. Check that iCloud Reminders is enabled on this Mac." : "Choose the lists to sync."
        } catch {
            failed = true
            status = BridgeError.permission.localizedDescription
        }
    }

    func saveKey() {
        let token = inputKey.trimmingCharacters(in: .whitespacesAndNewlines)
        guard token.range(of: "^lpr_[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil else {
            failed = true
            status = "Copy the sync key from LaunchPAD Settings → Integrations."
            return
        }
        guard SyncKeychain.save(token) else {
            failed = true
            status = "The sync key could not be saved to your Mac’s Keychain."
            return
        }
        key = token
        ready = true
        inputKey = ""
        failed = false
        status = "Sync key saved."
    }

    func updateLoginItem(_ enabled: Bool) {
        do {
            if enabled { try SMAppService.mainApp.register() }
            else { try SMAppService.mainApp.unregister() }
            loginItem = SMAppService.mainApp.status == .enabled
            if enabled && !loginItem {
                SMAppService.openSystemSettingsLoginItems()
                status = "Allow LaunchPAD Reminders in Login Items to start it automatically."
            }
        } catch {
            failed = true
            status = "Could not update Login Items. You can open the app manually after signing in."
        }
    }

    func sync() async {
        guard canSync else { return }
        busy = true
        failed = false
        status = "Syncing…"
        let selected = selection
        let syncAll = allICloudLists
        defer { busy = false }
        do {
            guard EKEventStore.authorizationStatus(for: .reminder) == .fullAccess else { throw BridgeError.permission }
            reloadLists()
            let calendars = store.calendars(for: .reminder).filter { calendar in
                if syncAll { return calendar.source.title.caseInsensitiveCompare("iCloud") == .orderedSame }
                return selected.contains(calendar.calendarIdentifier)
            }
            guard !calendars.isEmpty, syncAll || calendars.count == selected.count else { throw BridgeError.missingLists }

            let snapshotAt = timestamps.string(from: Date())
            let predicate = store.predicateForReminders(in: calendars)
            let reminders: [EKReminder]? = await withCheckedContinuation { continuation in
                store.fetchReminders(matching: predicate) { continuation.resume(returning: $0) }
            }
            guard let reminders else { throw BridgeError.unavailable }
            let byList = Dictionary(grouping: reminders) { $0.calendar.calendarIdentifier }
            let lists = calendars.map { calendar in
                let name = calendar.title.trimmingCharacters(in: .whitespacesAndNewlines)
                return SyncedList(
                    id: calendar.calendarIdentifier,
                    name: String(decoding: (name.isEmpty ? "Reminders" : name).utf16.prefix(150), as: UTF16.self),
                    items: (byList[calendar.calendarIdentifier] ?? []).map { SyncedReminder($0, timestamps: timestamps) }
                )
            }
            let count = lists.reduce(0) { $0 + $1.items.count }
            let body = try JSONEncoder().encode(Snapshot(snapshotAt: snapshotAt, lists: lists))
            guard count <= 20_000, body.count <= 3_000_000 else { throw BridgeError.tooLarge }
            var request = URLRequest(url: URL(string: "https://launchpad.arandmedia.com/api/lifeos/apple-reminders/sync")!)
            request.httpMethod = "POST"
            request.timeoutInterval = 20
            request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
            let (_, response) = try await URLSession.shared.data(for: request)
            switch (response as? HTTPURLResponse)?.statusCode {
            case 200:
                defaults.set(Array(selected), forKey: "reminderLists")
                defaults.set(syncAll, forKey: "allICloudReminderLists")
                status = "Synced \(count) reminder\(count == 1 ? "" : "s") across \(lists.count) list\(lists.count == 1 ? "" : "s") at \(Date().formatted(date: .omitted, time: .shortened))."
            case 401: throw BridgeError.pairing
            case 429:
                // LaunchPAD accepts syncs at set times so its database can sleep in between.
                defaults.set(Array(selected), forKey: "reminderLists")
                defaults.set(syncAll, forKey: "allICloudReminderLists")
                status = "Waiting for LaunchPAD's next sync time (3 AM, 11 AM or 5 PM Central)."
            default: throw BridgeError.upload
            }
        } catch {
            failed = true
            status = (error as? BridgeError ?? .upload).localizedDescription
        }
    }
}

@main
struct LaunchPADRemindersApp: App {
    @StateObject private var bridge = RemindersBridge()

    var body: some Scene {
        Window("LaunchPAD Reminders", id: "reminders") {
            VStack(alignment: .leading, spacing: 15) {
                Text("Apple Reminders").font(.title.bold())
                Text("Sync your lists to LaunchPAD Reminders. Open reminders with due dates also appear on Calendar. Keep this app running for updates every five minutes.")
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Link("Open LaunchPAD Integrations", destination: URL(string: "https://launchpad.arandmedia.com/settings?tab=integrations")!)
                HStack {
                    SecureField(bridge.ready ? "Replace sync key" : "LaunchPAD sync key", text: $bridge.inputKey)
                    Button("Save Key", action: bridge.saveKey).disabled(bridge.inputKey.isEmpty || bridge.busy)
                }
                if bridge.lists.isEmpty {
                    Button("Allow Reminders Access") { Task { await bridge.allowAccess() } }
                } else {
                    Toggle("Sync all iCloud lists", isOn: $bridge.allICloudLists).disabled(bridge.busy)
                    if !bridge.allICloudLists {
                        Text("Lists to sync").font(.headline)
                        ScrollView {
                            VStack(alignment: .leading, spacing: 8) {
                                ForEach(bridge.lists) { list in
                                    Toggle("\(list.title) · \(list.account)", isOn: Binding(
                                        get: { bridge.selection.contains(list.id) },
                                        set: { selected in
                                            if selected { bridge.selection.insert(list.id) }
                                            else { bridge.selection.remove(list.id) }
                                        }
                                    ))
                                }
                            }.frame(maxWidth: .infinity, alignment: .leading)
                        }.frame(maxHeight: 165).disabled(bridge.busy)
                    }
                }
                Toggle("Start at login", isOn: Binding(get: { bridge.loginItem }, set: bridge.updateLoginItem))
                Button("Sync Now") { Task { await bridge.sync() } }
                    .buttonStyle(.borderedProminent)
                    .disabled(!bridge.canSync)
                if !bridge.status.isEmpty {
                    Text(bridge.status).foregroundStyle(bridge.failed ? Color.red : Color.secondary)
                }
            }
            .padding(24)
            .frame(minWidth: 490)
        }
        .windowResizability(.contentSize)
    }
}
