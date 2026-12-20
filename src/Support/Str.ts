import { pluralize } from "@boringnode/pluralize"

/** The string helpers Eloquent's conventions rely on, ported from Laravel's `Str`. */
export const Str = {
    /** Laravel's `Str::snake`: `BlogPost` becomes `blog_post`, `APIKey` becomes `a_p_i_key`. */
    snake(value: string, delimiter = '_'): string {
        if (/^[a-z]+$/.test(value)) {
            return value
        }

        const words = value.replace(/(^|\s)(\S)/g, (_, space, char) => space + char.toUpperCase()).replace(/\s+/g, '')

        return words.replace(/(.)(?=[A-Z])/g, `$1${delimiter}`).toLowerCase()
    },

    /** Laravel's `Str::studly`: `first_name` and `first-name` become `FirstName`. */
    studly(value: string): string {
        return value.split(/[\s_-]+/).filter(word => word !== '').map(word => word[0]!.toUpperCase() + word.slice(1)).join('')
    },

    /** Laravel's `Str::camel`: `first_name` becomes `firstName`. */
    camel(value: string): string {
        const studly = Str.studly(value)

        return studly.charAt(0).toLowerCase() + studly.slice(1)
    },

    /** Laravel's `Str::plural`, through the Doctrine Inflector port. */
    plural(value: string): string {
        return pluralize(value)
    },

    /** Laravel's `Str::pluralStudly`: only the last word is pluralized, `SalesPerson` becomes `SalesPeople`. */
    pluralStudly(value: string): string {
        let index = 0

        for (let i = value.length - 1; i > 0; i--) {
            if (/[A-Z]/.test(value[i]!)) {
                index = i
                break
            }
        }

        return value.slice(0, index) + Str.plural(value.slice(index))
    },
}
