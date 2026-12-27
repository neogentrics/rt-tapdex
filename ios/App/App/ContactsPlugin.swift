import Capacitor
import Contacts
import ContactsUI

// Opens the iPhone's own "new contact" screen with the details filled in. The person saves it (or not) there.
@objc(ContactsPlugin)
public class ContactsPlugin: CAPPlugin, CAPBridgedPlugin, CNContactViewControllerDelegate {
    public let identifier = "ContactsPlugin"
    public let jsName = "Contacts"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "add", returnType: CAPPluginReturnPromise)]

    @objc func add(_ call: CAPPluginCall) {
        let text = { (key: String) -> String in call.getString(key) ?? "" }
        let contact = CNMutableContact()
        let parts = PersonNameComponentsFormatter().personNameComponents(from: text("name"))
        contact.givenName = parts?.givenName ?? text("name")
        contact.middleName = parts?.middleName ?? ""
        contact.familyName = parts?.familyName ?? ""
        contact.organizationName = text("company")
        contact.jobTitle = text("title")
        if !text("phone").isEmpty { contact.phoneNumbers = [CNLabeledValue(label: CNLabelWork, value: CNPhoneNumber(stringValue: text("phone")))] }
        if !text("email").isEmpty { contact.emailAddresses = [CNLabeledValue(label: CNLabelWork, value: text("email") as NSString)] }
        if !text("website").isEmpty { contact.urlAddresses = [CNLabeledValue(label: CNLabelWork, value: text("website") as NSString)] }
        for link in (call.getArray("links") ?? []).prefix(12) {
            guard let entry = link as? JSObject, let url = entry["url"] as? String, !url.isEmpty else { continue }
            contact.urlAddresses.append(CNLabeledValue(label: entry["label"] as? String ?? CNLabelWork, value: url as NSString))
        }
        if !text("location").isEmpty {
            let address = CNMutablePostalAddress()
            address.street = text("location")
            contact.postalAddresses = [CNLabeledValue(label: CNLabelWork, value: address)]
        }
        if let photo = Data(base64Encoded: text("photo")), !photo.isEmpty { contact.imageData = photo }
        // The note is left out: writing a contact's note needs a permission Apple grants app by app.

        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else { call.reject("The contact screen could not be opened."); return }
            let screen = CNContactViewController(forNewContact: contact)
            screen.delegate = self
            host.present(UINavigationController(rootViewController: screen), animated: true)
            call.resolve()
        }
    }

    public func contactViewController(_ viewController: CNContactViewController, didCompleteWith contact: CNContact?) {
        viewController.dismiss(animated: true)
    }
}
